import { describe, expect, it } from "vitest";
import { libraryTestApp } from "./test-app";

const body = { name: "Mine", title: "My diagram", source: "@startuml\nA -> B\n@enduml" };

async function setup() {
  const { as, app } = await libraryTestApp(["ada", "bob"]);
  return { ada: as("ada"), bob: as("bob"), app };
}

describe("templates CRUD", () => {
  it("lists the built-ins first, then creates, reads, updates and deletes your own", async () => {
    const { ada } = await setup();
    const first = (await ada("GET", "/templates")).body as { id: string; builtin: boolean }[];
    expect(first.map((t) => t.id)).toEqual([
      "component",
      "sequence",
      "flow",
      "mermaid-component",
      "mermaid-sequence",
      "mermaid-flow",
    ]);
    expect(first.every((t) => t.builtin)).toBe(true);

    const created = await ada("POST", "/templates", body);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ...body, format: "plantuml", builtin: false });
    const list = (await ada("GET", "/templates")).body as { id: string; builtin: boolean }[];
    expect(list).toHaveLength(7);
    expect(list[6]?.id).toBe(created.body.id);
    expect((await ada("GET", `/templates/${created.body.id}`)).body.name).toBe("Mine");
    const patched = await ada("PATCH", `/templates/${created.body.id}`, { source: "x" });
    expect(patched.body).toMatchObject({ source: "x", name: "Mine" });
    expect((await ada("DELETE", `/templates/${created.body.id}`)).status).toBe(204);
    expect((await ada("GET", `/templates/${created.body.id}`)).status).toBe(404);
  });

  it("returns a built-in on GET", async () => {
    const { ada } = await setup();
    const res = await ada("GET", "/templates/sequence");
    expect(res.status).toBe(200);
    expect(res.body.builtin).toBe(true);
  });

  it("refuses to edit or delete a built-in (404, like built-in themes)", async () => {
    const { ada } = await setup();
    expect((await ada("PATCH", "/templates/component", { name: "x" })).status).toBe(404);
    expect((await ada("DELETE", "/templates/component")).status).toBe(404);
    expect(((await ada("GET", "/templates")).body as unknown[]).length).toBe(6);
  });

  it("422s an invalid body naming the field, 400s bad JSON, 404s a malformed id", async () => {
    const { ada } = await setup();
    const bad = await ada("POST", "/templates", { ...body, name: "  " });
    expect(bad.status).toBe(422);
    expect(bad.body.message).toContain("name");
    expect((await ada("POST", "/templates", { ...body, format: "graphviz" })).status).toBe(422);
    const mermaid = { ...body, name: "Mermaid", format: "mermaid" };
    expect((await ada("POST", "/templates", mermaid)).body.format).toBe("mermaid");
    expect((await ada("POST", "/templates", { name: "x" })).status).toBe(422);
    const created = (await ada("POST", "/templates", body)).body;
    const badPatch = await ada("PATCH", `/templates/${created.id}`, { title: "" });
    expect(badPatch.status).toBe(422);
    expect(badPatch.body.message).toContain("title");
    expect((await ada("GET", "/templates/nope")).status).toBe(404);
    expect((await ada("PATCH", "/templates/nope", { name: "x" })).status).toBe(404);
  });

  it("409s a duplicate name on create and rename, ignoring case; other users may reuse it", async () => {
    const { ada, bob } = await setup();
    await ada("POST", "/templates", body);
    const dup = await ada("POST", "/templates", { ...body, name: " mine " });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe("duplicate_template_name");
    const other = (await ada("POST", "/templates", { ...body, name: "Other" })).body;
    expect((await ada("PATCH", `/templates/${other.id}`, { name: "MINE" })).status).toBe(409);
    expect((await ada("PATCH", `/templates/${other.id}`, { name: "Other" })).status).toBe(200);
    expect((await bob("POST", "/templates", body)).status).toBe(201);
  });

  it("requires a session", async () => {
    const { app } = await setup();
    const res = await app.request("/templates");
    expect(res.status).toBe(401);
  });
});

describe("default template", () => {
  const own = { name: "M", title: "T", format: "mermaid", source: "flowchart LR\n  A --> B\n" };

  it("fills a new diagram of its format that is sent without a source", async () => {
    const { ada, bob } = await setup();
    const made = await ada("POST", "/templates", { ...own, isDefault: true });
    expect(made.body.isDefault).toBe(true);
    const create = async (as: typeof ada, extra: object) =>
      (await as("POST", "/diagrams", { title: "d", ...extra })).body.source;

    expect(await create(ada, { format: "mermaid" })).toBe(own.source);
    expect(await create(ada, {})).toBe("");
    expect(await create(ada, { format: "mermaid", source: "" })).toBe("");
    expect(await create(ada, { format: "mermaid", source: "graph TD" })).toBe("graph TD");
    expect(await create(bob, { format: "mermaid" })).toBe("");

    await ada("PATCH", `/templates/${made.body.id}`, { isDefault: false });
    expect(await create(ada, { format: "mermaid" })).toBe("");
  });

  it("is off for built-ins, which cannot be made the default", async () => {
    const { ada } = await setup();
    const list = (await ada("GET", "/templates")).body as { isDefault: boolean }[];
    expect(list.every((t) => t.isDefault === false)).toBe(true);
    expect((await ada("PATCH", "/templates/mermaid-flow", { isDefault: true })).status).toBe(404);
  });
});
