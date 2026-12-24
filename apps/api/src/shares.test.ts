import { describe, expect, it } from "vitest";
import { RenderError } from "./render/renderer";
import { libraryTestApp } from "./test-app";

async function setup() {
  const t = await libraryTestApp();
  const ada = t.as("ada");
  const diagram = (
    await ada("POST", "/diagrams", { title: "Flow", source: "A -> B", folderId: null })
  ).body;
  return { ...t, ada, bob: t.as("bob"), diagram };
}
const anon = (app: { request: (p: string) => Response | Promise<Response> }, path: string) =>
  Promise.resolve(app.request(path));

describe("share links", () => {
  it("creates a link with an unguessable token and lists it", async () => {
    const { ada, diagram } = await setup();
    const a = await ada("POST", `/diagrams/${diagram.id}/shares`);
    const b = await ada("POST", `/diagrams/${diagram.id}/shares`);
    expect(a.status).toBe(201);
    expect(a.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.body.token).not.toBe(b.body.token);
    const list = await ada("GET", `/diagrams/${diagram.id}/shares`);
    expect(list.body.map((l: { token: string }) => l.token)).toEqual([b.body.token, a.body.token]);
  });

  it("serves the title and image while signed out, without the source", async () => {
    const { app, ada, diagram } = await setup();
    const { token } = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    const meta = await anon(app, `/public/shares/${token}`);
    expect(meta.status).toBe(200);
    expect(await meta.json()).toEqual({ format: "plantuml", title: "Flow" });
    const img = await anon(app, `/public/shares/${token}/image`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/svg+xml");
    expect(img.headers.get("content-security-policy")).toContain("sandbox");
    expect(img.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await img.text()).toContain("A -> B");
  });

  it("reflects later edits to the diagram", async () => {
    const { app, ada, diagram } = await setup();
    const { token } = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    await ada("PUT", `/diagrams/${diagram.id}`, {
      expectedVersion: 1,
      title: "Renamed",
      source: "C -> D",
    });
    expect(await (await anon(app, `/public/shares/${token}`)).json()).toEqual({
      format: "plantuml",
      title: "Renamed",
    });
    expect(await (await anon(app, `/public/shares/${token}/image`)).text()).toContain("C -> D");
  });

  it("404s a revoked, unknown, malformed or deleted-diagram token", async () => {
    const { app, ada, diagram } = await setup();
    const { token } = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    const other = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body.token;
    expect((await ada("DELETE", `/diagrams/${diagram.id}/shares/${token}`)).status).toBe(204);
    expect((await ada("DELETE", `/diagrams/${diagram.id}/shares/${token}`)).status).toBe(404);
    for (const t of [token, "x".repeat(43), "short", "a/../b"]) {
      expect((await anon(app, `/public/shares/${t}`)).status, t).toBe(404);
      expect((await anon(app, `/public/shares/${t}/image`)).status, t).toBe(404);
    }
    expect((await anon(app, `/public/shares/${other}`)).status).toBe(200);
    await ada("DELETE", `/diagrams/${diagram.id}`);
    expect((await anon(app, `/public/shares/${other}`)).status).toBe(404);
  });

  it("exposes only the shared diagram", async () => {
    const { app, ada, diagram } = await setup();
    const sibling = (
      await ada("POST", "/diagrams", { title: "Secret", source: "SECRET", folderId: null })
    ).body;
    const { token } = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    expect((await anon(app, `/public/shares/${token}`)).headers.get("content-type")).toContain(
      "json",
    );
    expect(await (await anon(app, `/public/shares/${token}/image`)).text()).not.toContain("SECRET");
    expect((await anon(app, `/diagrams/${sibling.id}`)).status).toBe(401);
    expect((await anon(app, `/diagrams/${diagram.id}`)).status).toBe(401);
    expect((await anon(app, `/public/shares/${sibling.id}`)).status).toBe(404);
  });

  it("owner routes need a session", async () => {
    const { app, diagram } = await setup();
    const res = await app.request(`/diagrams/${diagram.id}/shares`, { method: "POST" });
    expect(res.status).toBe(401);
  });

  it("maps render failures on the public image", async () => {
    const { app, ada, diagram } = await (async () => {
      const t = await libraryTestApp(["ada"], async () => {
        throw new RenderError("unavailable", "down");
      });
      const ada = t.as("ada");
      const diagram = (await ada("POST", "/diagrams", { title: "F", source: "x" })).body;
      return { ...t, ada, diagram };
    })();
    const { token } = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    expect((await anon(app, `/public/shares/${token}/image`)).status).toBe(502);
  });
});

describe("share links to a Mermaid diagram", () => {
  const source = "flowchart TD\n  A --> B";
  const preamble = '%%{init: {"theme": "forest"}}%%';

  async function shared(extra: object = {}) {
    const t = await setup();
    const diagram = (
      await t.ada("POST", "/diagrams", { title: "Sea", source, format: "mermaid", ...extra })
    ).body;
    const { token } = (await t.ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    const read = async () => (await anon(t.app, `/public/shares/${token}`)).json();
    return { ...t, diagram, token, read };
  }
  const theme = async (ada: Awaited<ReturnType<typeof setup>>["ada"], isDefault: boolean) =>
    (await ada("POST", "/themes", { name: "Mine", format: "mermaid", preamble, isDefault })).body;

  it("carries what the browser needs to draw it, and nothing else", async () => {
    const { read } = await shared({ style: { background: "#FFEEDD" } });
    expect(await read()).toEqual({
      format: "mermaid",
      title: "Sea",
      source,
      theme: "",
      style: { background: "#FFEEDD" },
    });
  });

  it("carries the text of the diagram's own theme", async () => {
    const t = await setup();
    const own = await theme(t.ada, false);
    const diagram = (await t.ada("POST", "/diagrams", { title: "Sea", source, format: "mermaid" }))
      .body;
    await t.ada("PUT", `/diagrams/${diagram.id}`, { expectedVersion: 1, themeId: own.id });
    const { token } = (await t.ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    expect(await (await anon(t.app, `/public/shares/${token}`)).json()).toMatchObject({
      theme: preamble,
    });
  });

  it("carries the owner's default Mermaid theme, as it is now", async () => {
    const { ada, read } = await shared();
    await theme(ada, true);
    expect(await read()).toMatchObject({ theme: preamble });
  });

  it("has no server-drawn image", async () => {
    const { app, token } = await shared();
    const res = await anon(app, `/public/shares/${token}/image`);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "unsupported_format" });
  });

  it("404s once revoked, without the source", async () => {
    const { app, ada, diagram, token } = await shared();
    await ada("DELETE", `/diagrams/${diagram.id}/shares/${token}`);
    const res = await anon(app, `/public/shares/${token}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found", message: "not found" });
  });
});
