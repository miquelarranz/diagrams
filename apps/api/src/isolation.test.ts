import { describe, expect, it } from "vitest";
import { libraryTestApp } from "./test-app";

/** Every library route, called by user B against user A's data. Add new routes here. */
describe("user isolation", () => {
  async function seed() {
    const { as } = await libraryTestApp();
    const ada = as("ada");
    const bob = as("bob");
    const folder = (await ada("POST", "/folders", { name: "ada's" })).body;
    const diagram = (
      await ada("POST", "/diagrams", { title: "ada's", source: "x", folderId: folder.id })
    ).body;
    const own = (await bob("POST", "/folders", { name: "bob's" })).body;
    return { ada, bob, folder, diagram, own };
  }

  it("lists nothing of A's for B", async () => {
    const { bob, folder } = await seed();
    expect((await bob("GET", "/folders")).body.map((f: { id: string }) => f.id)).not.toContain(
      folder.id,
    );
    expect((await bob("GET", "/diagrams")).body).toEqual([]);
  });

  it("never returns A's diagrams from a search by B", async () => {
    const { ada, bob } = await seed();
    expect((await ada("GET", "/search?q=ada")).body).toHaveLength(1);
    expect((await bob("GET", "/search?q=ada")).body).toEqual([]);
    expect((await bob("GET", "/search?q=x")).body).toEqual([]);
  });

  it("404s every route that names A's folder", async () => {
    const { bob, folder, own } = await seed();
    const calls: [string, string, unknown?][] = [
      ["PATCH", `/folders/${folder.id}`, { name: "hijack" }],
      ["POST", `/folders/${folder.id}/move`, { parentId: null }],
      ["DELETE", `/folders/${folder.id}?confirm=true`],
      ["POST", "/folders", { name: "x", parentId: folder.id }],
      ["POST", `/folders/${own.id}/move`, { parentId: folder.id }],
      ["POST", "/diagrams", { title: "x", folderId: folder.id }],
      ["GET", `/diagrams?folderId=${folder.id}`],
    ];
    for (const [m, p, b] of calls) expect((await bob(m, p, b)).status, `${m} ${p}`).toBe(404);
  });

  it("404s every route that names A's diagram", async () => {
    const { bob, diagram, own } = await seed();
    const calls: [string, string, unknown?][] = [
      ["GET", `/diagrams/${diagram.id}`],
      ["PUT", `/diagrams/${diagram.id}`, { expectedVersion: 1, source: "hijack" }],
      ["POST", `/diagrams/${diagram.id}/move`, { folderId: null }],
      ["DELETE", `/diagrams/${diagram.id}`],
      ["GET", `/diagrams/${diagram.id}/revisions`],
      ["GET", `/diagrams/${diagram.id}/revisions/1`],
      ["POST", `/diagrams/${diagram.id}/revisions/1/restore`, { expectedVersion: 1 }],
    ];
    for (const [m, p, b] of calls) expect((await bob(m, p, b)).status, `${m} ${p}`).toBe(404);
    // B cannot move their own diagram into A's folder either.
    const mine = (await bob("POST", "/diagrams", { title: "b" })).body;
    const { folder } = await seed();
    expect((await bob("POST", `/diagrams/${mine.id}/move`, { folderId: folder.id })).status).toBe(
      404,
    );
    expect(own).toBeTruthy();
  });

  it("leaves A's data untouched after B's attempts", async () => {
    const { ada, bob, folder, diagram } = await seed();
    await bob("PATCH", `/folders/${folder.id}`, { name: "hijack" });
    await bob("DELETE", `/folders/${folder.id}?confirm=true`);
    await bob("PUT", `/diagrams/${diagram.id}`, { expectedVersion: 1, source: "hijack" });
    await bob("DELETE", `/diagrams/${diagram.id}`);
    expect((await ada("GET", "/folders")).body[0].name).toBe("ada's");
    expect((await ada("GET", `/diagrams/${diagram.id}`)).body).toMatchObject({
      source: "x",
      version: 1,
    });
  });

  it("401s without a session", async () => {
    const { app } = await libraryTestApp();
    for (const [m, p] of [
      ["GET", "/folders"],
      ["GET", "/search?q=x"],
      ["POST", "/diagrams"],
      ["GET", "/diagrams/x/revisions"],
    ] as const) {
      expect((await app.request(p, { method: m })).status, `${m} ${p}`).toBe(401);
    }
  });

  it("404s share routes for A's diagram and A's links", async () => {
    const { ada, bob, diagram } = await seed();
    const { token } = (await ada("POST", `/diagrams/${diagram.id}/shares`)).body;
    const calls: [string, string][] = [
      ["POST", `/diagrams/${diagram.id}/shares`],
      ["GET", `/diagrams/${diagram.id}/shares`],
      ["DELETE", `/diagrams/${diagram.id}/shares/${token}`],
    ];
    for (const [m, p] of calls) expect((await bob(m, p)).status, `${m} ${p}`).toBe(404);
    // B's failed revoke must leave the link working.
    expect((await ada("GET", `/diagrams/${diagram.id}/shares`)).body).toHaveLength(1);
  });

  it("hides A's themes from B on every theme route", async () => {
    const { ada, bob } = await seed();
    const theme = (await ada("POST", "/themes", { name: "mine", isDefault: true })).body;
    const listed = (await bob("GET", "/themes")).body as { id: string; builtin: boolean }[];
    expect(listed.filter((t) => !t.builtin)).toEqual([]);
    const calls: [string, string, unknown?][] = [
      ["GET", `/themes/${theme.id}`],
      ["PATCH", `/themes/${theme.id}`, { name: "hijack" }],
      ["DELETE", `/themes/${theme.id}`],
    ];
    for (const [method, path, body] of calls) {
      expect((await bob(method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect((await ada("GET", `/themes/${theme.id}`)).body.name).toBe("mine");
  });
  it("hides A's templates from B on every template route", async () => {
    const { ada, bob } = await seed();
    const tpl = (
      await ada("POST", "/templates", { name: "mine", title: "t", source: "@startuml\n@enduml" })
    ).body;
    const listed = (await bob("GET", "/templates")).body as { builtin: boolean }[];
    expect(listed.filter((t) => !t.builtin)).toEqual([]);
    const calls: [string, string, unknown?][] = [
      ["GET", `/templates/${tpl.id}`],
      ["PATCH", `/templates/${tpl.id}`, { name: "hijack" }],
      ["DELETE", `/templates/${tpl.id}`],
    ];
    for (const [method, path, body] of calls) {
      expect((await bob(method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect((await ada("GET", `/templates/${tpl.id}`)).body.name).toBe("mine");
  });
});
