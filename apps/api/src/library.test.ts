import { describe, expect, it } from "vitest";
import { MAX_REVISIONS } from "./store/library";
import { libraryTestApp } from "./test-app";

const SRC = "@startuml\nA -> B\n@enduml";

async function setup() {
  const { as } = await libraryTestApp();
  return as("ada");
}

describe("folders", () => {
  it("creates, lists and renames", async () => {
    const ada = await setup();
    const root = await ada("POST", "/folders", { name: "Work" });
    expect(root.status).toBe(201);
    const child = await ada("POST", "/folders", { name: "Sub", parentId: root.body.id });
    expect(child.body.parentId).toBe(root.body.id);
    expect((await ada("GET", "/folders")).body).toHaveLength(2);
    const renamed = await ada("PATCH", `/folders/${root.body.id}`, { name: "Play" });
    expect(renamed.body.name).toBe("Play");
  });

  it("rejects bad input with 422 and malformed JSON with 400", async () => {
    const ada = await setup();
    expect((await ada("POST", "/folders", { name: "" })).status).toBe(422);
    expect((await ada("POST", "/folders", { name: "x", parentId: "nope" })).status).toBe(422);
    const res = await ada("POST", "/folders", undefined);
    expect(res.status).toBe(400);
  });

  it("404s a missing parent and a non-uuid id", async () => {
    const ada = await setup();
    const missing = "00000000-0000-4000-8000-000000000000";
    expect((await ada("POST", "/folders", { name: "x", parentId: missing })).status).toBe(404);
    expect((await ada("PATCH", "/folders/not-a-uuid", { name: "x" })).status).toBe(404);
    expect((await ada("DELETE", `/folders/${missing}`)).status).toBe(404);
  });

  it("refuses to move a folder into itself or a descendant with 422", async () => {
    const ada = await setup();
    const a = (await ada("POST", "/folders", { name: "a" })).body;
    const b = (await ada("POST", "/folders", { name: "b", parentId: a.id })).body;
    const c = (await ada("POST", "/folders", { name: "c", parentId: b.id })).body;
    for (const target of [a.id, b.id, c.id]) {
      const res = await ada("POST", `/folders/${a.id}/move`, { parentId: target });
      expect(res.status, target).toBe(422);
    }
    const ok = await ada("POST", `/folders/${c.id}/move`, { parentId: a.id });
    expect(ok.body.parentId).toBe(a.id);
    const toRoot = await ada("POST", `/folders/${c.id}/move`, { parentId: null });
    expect(toRoot.body.parentId).toBeNull();
    const folders = (await ada("GET", "/folders")).body as {
      id: string;
      parentId: string | null;
    }[];
    expect(folders.find((f) => f.id === a.id)?.parentId).toBeNull();
  });

  it("refuses to delete a folder with content unless confirm=true", async () => {
    const ada = await setup();
    const f = (await ada("POST", "/folders", { name: "f" })).body;
    const d = (await ada("POST", "/diagrams", { title: "d", folderId: f.id })).body;
    const refused = await ada("DELETE", `/folders/${f.id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("folder_not_empty");
    expect((await ada("GET", `/diagrams/${d.id}`)).status).toBe(200);
    expect((await ada("DELETE", `/folders/${f.id}?confirm=true`)).status).toBe(204);
    expect((await ada("GET", `/diagrams/${d.id}`)).status).toBe(404);
  });

  it("deletes an empty folder without confirm", async () => {
    const ada = await setup();
    const f = (await ada("POST", "/folders", { name: "f" })).body;
    expect((await ada("DELETE", `/folders/${f.id}`)).status).toBe(204);
  });
});

describe("diagrams", () => {
  it("creates with format plantuml by default and reads it back", async () => {
    const ada = await setup();
    const res = await ada("POST", "/diagrams", { title: "Flow", source: SRC });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      format: "plantuml",
      version: 1,
      folderId: null,
      themeId: null,
    });
    const got = await ada("GET", `/diagrams/${res.body.id}`);
    expect(got.body).toMatchObject({ format: "plantuml", source: SRC });
    const list = await ada("GET", "/diagrams");
    expect(list.body[0]).toMatchObject({ format: "plantuml" });
    expect(list.body[0]).not.toHaveProperty("source");
  });

  it("creates a Mermaid diagram and reads it back", async () => {
    const ada = await setup();
    const res = await ada("POST", "/diagrams", {
      title: "m",
      source: "flowchart LR",
      format: "mermaid",
    });
    expect(res.status).toBe(201);
    expect((await ada("GET", `/diagrams/${res.body.id}`)).body.format).toBe("mermaid");
  });

  it("rejects an unknown format with 422", async () => {
    const ada = await setup();
    const res = await ada("POST", "/diagrams", { title: "x", format: "graphviz" });
    expect(res.status).toBe(422);
    expect((await ada("GET", "/diagrams")).body).toEqual([]);
  });

  it("filters the list by folder or root", async () => {
    const ada = await setup();
    const f = (await ada("POST", "/folders", { name: "f" })).body;
    await ada("POST", "/diagrams", { title: "in", folderId: f.id });
    await ada("POST", "/diagrams", { title: "out" });
    expect(
      (await ada("GET", `/diagrams?folderId=${f.id}`)).body.map((d: { title: string }) => d.title),
    ).toEqual(["in"]);
    expect(
      (await ada("GET", "/diagrams?folderId=root")).body.map((d: { title: string }) => d.title),
    ).toEqual(["out"]);
    expect((await ada("GET", "/diagrams?folderId=bad")).status).toBe(404);
  });

  it("saves with the current version and 409s a stale one without changing anything", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "t", source: "one" })).body;
    const ok = await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, source: "two" });
    expect(ok.body).toMatchObject({ version: 2, source: "two" });
    const stale = await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, source: "lost" });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("version_conflict");
    expect((await ada("GET", `/diagrams/${d.id}`)).body).toMatchObject({
      version: 2,
      source: "two",
    });
    expect((await ada("GET", `/diagrams/${d.id}/revisions`)).body).toHaveLength(2);
  });

  it("requires expectedVersion on a save", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "t" })).body;
    expect((await ada("PUT", `/diagrams/${d.id}`, { source: "x" })).status).toBe(422);
  });

  it("moves a diagram, 404s a missing target folder, deletes", async () => {
    const ada = await setup();
    const f = (await ada("POST", "/folders", { name: "f" })).body;
    const d = (await ada("POST", "/diagrams", { title: "t" })).body;
    expect((await ada("POST", `/diagrams/${d.id}/move`, { folderId: f.id })).body.folderId).toBe(
      f.id,
    );
    const missing = "00000000-0000-4000-8000-000000000000";
    expect((await ada("POST", `/diagrams/${d.id}/move`, { folderId: missing })).status).toBe(404);
    expect((await ada("DELETE", `/diagrams/${d.id}`)).status).toBe(204);
    expect((await ada("DELETE", `/diagrams/${d.id}`)).status).toBe(404);
  });
});

describe("revisions", () => {
  it("lists past revisions newest first and restores one as a new save", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "v1", source: "one" })).body;
    await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, title: "v2", source: "two" });
    const list = (await ada("GET", `/diagrams/${d.id}/revisions`)).body;
    expect(list.map((r: { version: number }) => r.version)).toEqual([2, 1]);
    expect((await ada("GET", `/diagrams/${d.id}/revisions/1`)).body).toMatchObject({
      source: "one",
      title: "v1",
    });
    const restored = await ada("POST", `/diagrams/${d.id}/revisions/1/restore`, {
      expectedVersion: 2,
    });
    expect(restored.body).toMatchObject({ version: 3, source: "one", title: "v1" });
    expect((await ada("GET", `/diagrams/${d.id}/revisions`)).body).toHaveLength(3);
  });

  it("409s a restore against a stale version and 404s an unknown revision", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "t", source: "one" })).body;
    expect(
      (await ada("POST", `/diagrams/${d.id}/revisions/1/restore`, { expectedVersion: 5 })).status,
    ).toBe(409);
    expect((await ada("GET", `/diagrams/${d.id}/revisions/9`)).status).toBe(404);
    expect((await ada("GET", `/diagrams/${d.id}/revisions/abc`)).status).toBe(404);
    expect(
      (await ada("POST", `/diagrams/${d.id}/revisions/9/restore`, { expectedVersion: 1 })).status,
    ).toBe(404);
  });

  it("caps history", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "t" })).body;
    for (let v = 1; v <= MAX_REVISIONS + 2; v++) {
      await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: v, source: `s${v}` });
    }
    expect((await ada("GET", `/diagrams/${d.id}/revisions`)).body).toHaveLength(MAX_REVISIONS);
  });
});

describe("search", () => {
  it("finds by title or source, shows no match as empty, ignores blank queries", async () => {
    const ada = await setup();
    await ada("POST", "/diagrams", { title: "Login flow", source: SRC });
    expect((await ada("GET", "/search?q=login")).body).toHaveLength(1);
    expect((await ada("GET", "/search?q=B")).body).toHaveLength(1);
    expect((await ada("GET", "/search?q=nothing")).body).toEqual([]);
    expect((await ada("GET", "/search?q=%20")).body).toEqual([]);
    expect((await ada("GET", "/search")).body).toEqual([]);
    expect((await ada("GET", `/search?q=${"a".repeat(201)}`)).status).toBe(422);
  });
});

describe("diagram style", () => {
  const style = { background: "#101010", fontSize: 18 };
  const invalid = [
    ["bad color", { background: "red" }],
    ["unknown key", { nope: 1 }],
    ["out of range", { fontSize: 99 }],
    ["not an object", null],
  ] as const;

  it("is empty by default and saved with a new version", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "d" })).body;
    expect(d.style).toEqual({});
    const saved = await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, style });
    expect(saved.body).toMatchObject({ version: 2, style });
    expect((await ada("GET", "/diagrams")).body[0].style).toEqual(style);
    const stale = await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, style: {} });
    expect(stale.status).toBe(409);
    expect((await ada("GET", `/diagrams/${d.id}`)).body.style).toEqual(style);
  });

  it("comes back with source and theme when a version is restored", async () => {
    const ada = await setup();
    const d = (await ada("POST", "/diagrams", { title: "d", source: SRC, style, themeId: "plain" }))
      .body;
    await ada("PUT", `/diagrams/${d.id}`, {
      expectedVersion: 1,
      source: "changed",
      style: {},
      themeId: null,
    });
    expect((await ada("GET", `/diagrams/${d.id}/revisions/1`)).body.style).toEqual(style);
    const restored = await ada("POST", `/diagrams/${d.id}/revisions/1/restore`, {
      expectedVersion: 2,
    });
    expect(restored.body).toMatchObject({ version: 3, source: SRC, themeId: "plain", style });
  });

  it.each(invalid)("400s an invalid style (%s) and saves nothing", async (_, bad) => {
    const ada = await setup();
    const created = await ada("POST", "/diagrams", { title: "bad", style: bad });
    expect(created.status).toBe(400);
    expect((await ada("GET", "/diagrams")).body).toEqual([]);

    const d = (await ada("POST", "/diagrams", { title: "d", style })).body;
    const saved = await ada("PUT", `/diagrams/${d.id}`, {
      expectedVersion: 1,
      source: "lost",
      style: bad,
    });
    expect(saved.status).toBe(400);
    expect((await ada("GET", `/diagrams/${d.id}`)).body).toEqual(d);
  });
});
