import { describe, expect, it } from "vitest";
import { RenderError } from "./render/renderer";
import { libraryTestApp } from "./test-app";

interface Rpc {
  result: {
    tools: { name: string; description: string }[];
    isError?: boolean;
    content: { text: string }[];
  };
}

const rpc = (method: string, params: unknown = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
const call = (name: string, args: unknown = {}) => rpc("tools/call", { name, arguments: args });

async function setup(render?: Parameters<typeof libraryTestApp>[1]) {
  const t = await libraryTestApp(["ada", "bob"], render);
  const token = async (name: string) =>
    ((await t.as(name)("POST", "/tokens", { name: "claude" })).body as { token: string }).token;
  /** One MCP request with a bearer token. */
  const mcp = async (bearer: string | undefined, body: unknown) => {
    const res = await t.app.request("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return {
      res,
      json: (res.headers.get("content-type")?.includes("json") ? await res.json() : null) as Rpc,
    };
  };
  const tool = async (bearer: string, name: string, args: unknown = {}) => {
    const { json } = await mcp(bearer, call(name, args));
    const { result } = json;
    return { isError: result.isError === true, text: result.content.map((c) => c.text).join("\n") };
  };
  return { ...t, token, mcp, tool };
}

describe("personal access tokens", () => {
  it("are shown once, listed without the secret, and revocable", async () => {
    const { as, token } = await setup();
    const secret = await token("ada");
    expect(secret).toMatch(/^dg_/);
    const list = (await as("ada")("GET", "/tokens")).body;
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(secret);
    expect((await as("ada")("DELETE", `/tokens/${list[0].id}`)).status).toBe(204);
    expect((await as("ada")("GET", "/tokens")).body[0].revokedAt).not.toBeNull();
  });

  it("422 on a missing name", async () => {
    const { as } = await setup();
    expect((await as("ada")("POST", "/tokens", {})).status).toBe(422);
  });

  it("can call only the routes the tools use", async () => {
    const { withToken, token } = await setup();
    const t = withToken(await token("ada"));
    expect((await t("GET", "/diagrams")).status).toBe(200);
    expect((await t("POST", "/diagrams", { title: "a" })).status).toBe(201);
    for (const [m, p] of [
      ["GET", "/tokens"],
      ["POST", "/tokens"],
      ["DELETE", "/diagrams/0198a000-0000-7000-8000-000000000000"],
      ["POST", "/folders"],
      ["GET", "/oauth/grants"],
    ] as const) {
      expect((await t(m, p, m === "POST" ? { name: "x" } : undefined)).status, `${m} ${p}`).toBe(
        403,
      );
    }
  });

  it("is refused on shares and render too", async () => {
    const { withToken, token, as } = await setup();
    const t = withToken(await token("ada"));
    const d = (await as("ada")("POST", "/diagrams", { title: "a" })).body;
    for (const [m, p] of [
      ["POST", `/diagrams/${d.id}/shares`],
      ["POST", "/render"],
    ] as const) {
      expect((await t(m, p, m === "POST" ? {} : undefined)).status, `${m} ${p}`).toBe(403);
    }
  });

  it("get 401 once revoked, and for a made-up token", async () => {
    const { as, withToken, token, mcp } = await setup();
    const secret = await token("ada");
    expect((await withToken(secret)("GET", "/diagrams")).status).toBe(200);
    const [{ id }] = (await as("ada")("GET", "/tokens")).body;
    await as("ada")("DELETE", `/tokens/${id}`);
    expect((await withToken(secret)("GET", "/diagrams")).status).toBe(401);
    expect((await mcp(secret, rpc("tools/list"))).res.status).toBe(401);
    expect((await withToken("dg_nope")("GET", "/diagrams")).status).toBe(401);
  });

  it("a bad token is 401 even next to a good session cookie", async () => {
    const { app } = await setup();
    const res = await app.request("/diagrams", { headers: { authorization: "Bearer dg_nope" } });
    expect(res.status).toBe(401);
  });

  it("user B cannot list or revoke A's tokens", async () => {
    const { as, token } = await setup();
    await token("ada");
    const [{ id }] = (await as("ada")("GET", "/tokens")).body;
    expect((await as("bob")("GET", "/tokens")).body).toEqual([]);
    expect((await as("bob")("DELETE", `/tokens/${id}`)).status).toBe(404);
  });
});

describe("/mcp", () => {
  it("401 with a pointer to the resource metadata without a token", async () => {
    const { mcp } = await setup();
    const { res } = await mcp(undefined, rpc("tools/list"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("oauth-protected-resource");
  });

  it("lists the seven tools", async () => {
    const { mcp, token } = await setup();
    const { json } = await mcp(await token("ada"), rpc("tools/list"));
    expect(json.result.tools.map((x) => x.name).sort()).toEqual([
      "create_diagram",
      "get_diagram",
      "list_diagrams",
      "list_templates",
      "list_themes",
      "move_diagram",
      "update_diagram",
    ]);
  });

  it("gives the house-style rules in the descriptions", async () => {
    const { mcp, token } = await setup();
    const { json } = await mcp(await token("ada"), rpc("tools/list"));
    const create = json.result.tools.find((x) => x.name === "create_diagram");
    expect(create?.description).toMatch(/simple and abstract/);
    expect(create?.description).toMatch(/few nodes/);
  });

  it("create_diagram returns the id; get, move and list work on it", async () => {
    const { tool, token, as } = await setup();
    const secret = await token("ada");
    const created = await tool(secret, "create_diagram", {
      title: "Flow",
      source: "@startuml\nA->B\n@enduml",
    });
    expect(created.isError).toBe(false);
    const id = /id ([0-9a-f-]{36})/.exec(created.text)?.[1] as string;
    expect((await as("ada")("GET", `/diagrams/${id}`)).body.title).toBe("Flow");
    expect((await tool(secret, "get_diagram", { id })).text).toContain("A->B");
    const folder = (await as("ada")("POST", "/folders", { name: "f" })).body;
    expect((await tool(secret, "move_diagram", { id, folderId: folder.id })).isError).toBe(false);
    expect((await as("ada")("GET", `/diagrams/${id}`)).body.folderId).toBe(folder.id);
    expect((await tool(secret, "list_diagrams", { folderId: folder.id })).text).toContain(id);
    expect((await tool(secret, "list_themes")).text).toContain("plain");
  });

  it("list_templates returns built-ins and the user's own, never another user's", async () => {
    const { tool, token, as } = await setup();
    await as("ada")("POST", "/templates", {
      name: "Ada tpl",
      title: "T",
      source: "@startuml\nX->Y\n@enduml",
    });
    await as("bob")("POST", "/templates", { name: "Bob secret", title: "B", source: "bob-src" });
    const res = await tool(await token("ada"), "list_templates");
    expect(res.isError).toBe(false);
    expect(res.text).toContain("Ada tpl");
    expect(res.text).toContain("X->Y");
    expect(res.text).toContain("builtin: true");
    expect(res.text).toContain("builtin: false");
    expect(res.text).not.toContain("Bob secret");
    expect(res.text).not.toContain("bob-src");
  });

  it("update_diagram with a stale version is a tool error and changes nothing", async () => {
    const { tool, token, as } = await setup();
    const secret = await token("ada");
    const d = (await as("ada")("POST", "/diagrams", { title: "t", source: "v1" })).body;
    expect(
      (await tool(secret, "update_diagram", { id: d.id, expectedVersion: 1, source: "v2" }))
        .isError,
    ).toBe(false);
    const stale = await tool(secret, "update_diagram", {
      id: d.id,
      expectedVersion: 1,
      source: "v3",
    });
    expect(stale.isError).toBe(true);
    expect(stale.text).toMatch(/conflict/i);
    expect((await as("ada")("GET", `/diagrams/${d.id}`)).body).toMatchObject({
      source: "v2",
      version: 2,
    });
  });

  it("invalid source comes back as a tool error with the message, and is not saved", async () => {
    const { tool, token, as } = await setup(async (src) => {
      if (src.includes("bad")) throw new RenderError("invalid_source", "Syntax Error?", 2);
      return { body: new Uint8Array(), contentType: "image/svg+xml" };
    });
    const secret = await token("ada");
    const r = await tool(secret, "create_diagram", { title: "t", source: "bad" });
    expect(r).toMatchObject({ isError: true });
    expect(r.text).toContain("Syntax Error? (line 2)");
    expect((await as("ada")("GET", "/diagrams")).body).toEqual([]);
    const d = (await as("ada")("POST", "/diagrams", { title: "t", source: "ok" })).body;
    const u = await tool(secret, "update_diagram", { id: d.id, expectedVersion: 1, source: "bad" });
    expect(u.isError).toBe(true);
    expect(u.text).toContain("Syntax Error?");
  });

  it("an unsupported format is a tool error listing the supported ones", async () => {
    const { tool, token } = await setup();
    const r = await tool(await token("ada"), "create_diagram", {
      title: "t",
      source: "x",
      format: "graphviz",
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("plantuml");
    expect(r.text).toContain("mermaid");
  });

  it("creates a Mermaid diagram", async () => {
    const { tool, token, as } = await setup();
    const created = await tool(await token("ada"), "create_diagram", {
      title: "M",
      source: "flowchart LR\n  A --> B",
      format: "mermaid",
    });
    expect(created.isError).toBe(false);
    const id = /id ([0-9a-f-]{36})/.exec(created.text)?.[1] as string;
    expect((await as("ada")("GET", `/diagrams/${id}`)).body.format).toBe("mermaid");
  });

  it("invalid Mermaid is a tool error with the parser message, and is not saved", async () => {
    const { tool, token, as } = await setup();
    const res = await tool(await token("ada"), "create_diagram", {
      title: "M",
      source: "sequenceDiagram\n  A->>B hi",
      format: "mermaid",
    });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/Invalid mermaid source: Parse error on line 2/);
    expect((await as("ada")("GET", "/diagrams")).body).toEqual([]);
  });

  it("update_diagram checks a Mermaid diagram as Mermaid", async () => {
    const { tool, token, as } = await setup(async () => {
      throw new RenderError("invalid_source", "PlantUML was asked", 1);
    });
    const secret = await token("ada");
    const d = (
      await as("ada")("POST", "/diagrams", {
        title: "m",
        source: "flowchart LR\n  A --> B",
        format: "mermaid",
      })
    ).body;
    const update = (source: string) =>
      tool(secret, "update_diagram", { id: d.id, expectedVersion: 1, source });
    const bad = await update("@startuml\nA->B\n@enduml");
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/Invalid mermaid source: No diagram type detected/);
    expect((await as("ada")("GET", `/diagrams/${d.id}`)).body.version).toBe(1);
    expect((await update("flowchart LR\n  A --> C")).isError).toBe(false);
  });

  it("list_templates shows each template's format and filters by it", async () => {
    const { tool, token, as } = await setup();
    await as("ada")("POST", "/templates", {
      name: "Mermaid tpl",
      title: "T",
      source: "flowchart LR\n  X --> Y",
      format: "mermaid",
    });
    const secret = await token("ada");
    const all = (await tool(secret, "list_templates")).text;
    expect(all).toMatch(/Mermaid tpl \(format: mermaid,/);
    expect(all).toMatch(/Component \(format: plantuml,/);
    const mermaid = (await tool(secret, "list_templates", { format: "mermaid" })).text;
    expect(mermaid).toContain("Mermaid tpl");
    expect(mermaid).not.toContain("format: plantuml");
    expect((await tool(secret, "list_templates", { format: "plantuml" })).text).not.toContain(
      "Mermaid tpl",
    );
    expect((await tool(secret, "list_templates", { format: "graphviz" })).isError).toBe(true);
  });

  it("list_themes shows each theme's format and filters by it", async () => {
    const { tool, token, as } = await setup();
    const secret = await token("ada");
    const builtin = (await tool(secret, "list_themes", { format: "mermaid" })).text;
    expect(builtin).toMatch(/- mermaid-plain: Plain \(format: mermaid\)/);
    expect(builtin).not.toContain("format: plantuml");
    await as("ada")("POST", "/themes", { name: "Dusk", preamble: "x", format: "mermaid" });
    const all = (await tool(secret, "list_themes")).text;
    expect(all).toMatch(/: Dusk \(format: mermaid\)/);
    expect(all).toMatch(/- plain: .*\(format: plantuml\)/);
    const mermaid = (await tool(secret, "list_themes", { format: "mermaid" })).text;
    expect(mermaid).toContain("Dusk");
    expect(mermaid).not.toContain("format: plantuml");
    expect((await tool(secret, "list_themes", { format: "plantuml" })).text).not.toContain("Dusk");
    expect((await tool(secret, "list_themes", { format: "graphviz" })).isError).toBe(true);
  });

  it("never shows another user's diagrams", async () => {
    const { tool, token, as } = await setup();
    const d = (await as("ada")("POST", "/diagrams", { title: "secret", source: "x" })).body;
    const folder = (await as("ada")("POST", "/folders", { name: "f" })).body;
    const bob = await token("bob");
    expect((await tool(bob, "list_diagrams")).text).not.toContain(d.id);
    for (const [name, args] of [
      ["get_diagram", { id: d.id }],
      ["update_diagram", { id: d.id, expectedVersion: 1, title: "x" }],
      ["move_diagram", { id: d.id, folderId: null }],
    ] as const) {
      const r = await tool(bob, name, args);
      expect(r.isError, name).toBe(true);
      expect(r.text, name).toMatch(/not found/i);
    }
    const own = (await as("bob")("POST", "/diagrams", { title: "b" })).body;
    expect((await tool(bob, "move_diagram", { id: own.id, folderId: folder.id })).isError).toBe(
      true,
    );
    expect(
      (await tool(bob, "create_diagram", { title: "x", source: "y", folderId: folder.id })).isError,
    ).toBe(true);
    expect((await as("ada")("GET", `/diagrams/${d.id}`)).body.title).toBe("secret");
  });
});
