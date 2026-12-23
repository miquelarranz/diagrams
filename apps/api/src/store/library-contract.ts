import { beforeEach, describe, expect, it } from "vitest";
import { type LibraryStore, MAX_REVISIONS } from "./library";

/**
 * Behaviour every `LibraryStore` must have. `make` returns a store plus a way to get a fresh user
 * id (the Postgres store needs real `users` rows; the filesystem store can return any string).
 */
export function libraryStoreContract(
  name: string,
  make: () => Promise<{ store: LibraryStore; newUser: () => Promise<string> }>,
) {
  describe(`LibraryStore contract: ${name}`, () => {
    let store: LibraryStore;
    let a: string;
    let b: string;

    beforeEach(async () => {
      const made = await make();
      store = made.store;
      a = await made.newUser();
      b = await made.newUser();
    });

    const diagramInput = (over: Partial<Parameters<LibraryStore["createDiagram"]>[1]> = {}) => ({
      title: "Flow",
      source: "@startuml\n@enduml",
      folderId: null,
      format: "plantuml" as "plantuml" | "mermaid",
      themeId: null,
      ...over,
    });

    it("counts the user's diagrams that use a theme", async () => {
      await store.createDiagram(a, diagramInput({ themeId: "t1" }));
      await store.createDiagram(a, diagramInput({ themeId: "t1" }));
      await store.createDiagram(a, diagramInput({ themeId: "t2" }));
      await store.createDiagram(b, diagramInput({ themeId: "t1" }));
      expect(await store.countDiagramsUsingTheme(a, "t1")).toBe(2);
      expect(await store.countDiagramsUsingTheme(a, "none")).toBe(0);
    });

    describe("mermaid format", () => {
      const source = "flowchart LR\n  A --> B";

      it("is kept by create, read, list, search, save, move and revisions", async () => {
        const f = await store.createFolder(a, { name: "f", parentId: null });
        const d = await store.createDiagram(a, diagramInput({ format: "mermaid", source }));
        expect(d).toMatchObject({ format: "mermaid", title: "Flow", source });
        expect((await store.getDiagram(a, d.id))?.format).toBe("mermaid");
        expect((await store.listDiagrams(a))[0]?.format).toBe("mermaid");
        expect((await store.searchDiagrams(a, "flowchart", 10))[0]?.format).toBe("mermaid");
        const res = await store.updateDiagram(a, d.id, { expectedVersion: 1, title: "New" });
        expect(res.status === "ok" && res.diagram).toMatchObject({ format: "mermaid", source });
        const moved = await store.moveDiagram(a, d.id, f.id);
        expect(moved).toMatchObject({ format: "mermaid", title: "New", folderId: f.id });
        expect((await store.getRevision(a, d.id, 1))?.source).toBe(source);
        expect((await store.listDiagrams(a)).map((x) => x.id)).toEqual([d.id]);
      });

      it("lives beside a PlantUML diagram of the same title", async () => {
        const p = await store.createDiagram(a, diagramInput());
        const m = await store.createDiagram(a, diagramInput({ format: "mermaid", source }));
        const all = await store.listDiagrams(a);
        expect(all.map((d) => [d.title, d.format]).sort()).toEqual([
          ["Flow", "mermaid"],
          ["Flow", "plantuml"],
        ]);
        expect((await store.getDiagram(a, p.id))?.format).toBe("plantuml");
        expect((await store.getDiagram(a, m.id))?.source).toBe(source);
      });
    });

    describe("style", () => {
      const style = { background: "#101010", fontSize: 18, shadows: true };

      it("is empty when a diagram is created without one", async () => {
        const d = await store.createDiagram(a, diagramInput());
        expect(d.style).toEqual({});
        expect((await store.getDiagram(a, d.id))?.style).toEqual({});
        expect((await store.listDiagrams(a))[0]?.style).toEqual({});
        expect((await store.getRevision(a, d.id, 1))?.style).toEqual({});
      });

      it("is stored on create and read, listed and found by search", async () => {
        const d = await store.createDiagram(a, diagramInput({ style }));
        expect(d.style).toEqual(style);
        expect((await store.getDiagram(a, d.id))?.style).toEqual(style);
        expect((await store.listDiagrams(a))[0]?.style).toEqual(style);
        expect((await store.searchDiagrams(a, "Flow", 10))[0]?.style).toEqual(style);
        expect((await store.getRevision(a, d.id, 1))?.style).toEqual(style);
      });

      it("is saved as a new version, kept by other saves and can be cleared", async () => {
        const d = await store.createDiagram(a, diagramInput());
        const saved = await store.updateDiagram(a, d.id, { expectedVersion: 1, style });
        expect(saved.status === "ok" && saved.diagram).toMatchObject({ version: 2, style });
        const other = await store.updateDiagram(a, d.id, { expectedVersion: 2, title: "T" });
        expect(other.status === "ok" && other.diagram.style).toEqual(style);
        const cleared = await store.updateDiagram(a, d.id, { expectedVersion: 3, style: {} });
        expect(cleared.status === "ok" && cleared.diagram.style).toEqual({});
        expect((await store.getRevision(a, d.id, 1))?.style).toEqual({});
        expect((await store.getRevision(a, d.id, 2))?.style).toEqual(style);
        expect((await store.getRevision(a, d.id, 4))?.style).toEqual({});
      });

      it("is not changed by a stale save or a move", async () => {
        const d = await store.createDiagram(a, diagramInput({ style }));
        await store.updateDiagram(a, d.id, { expectedVersion: 1, source: "v2" });
        const stale = await store.updateDiagram(a, d.id, { expectedVersion: 1, style: {} });
        expect(stale).toEqual({ status: "conflict", currentVersion: 2 });
        expect((await store.moveDiagram(a, d.id, null))?.style).toEqual(style);
        expect((await store.getDiagram(a, d.id))?.style).toEqual(style);
      });
    });

    describe("folders", () => {
      it("creates, reads, lists and renames", async () => {
        const root = await store.createFolder(a, { name: "Root", parentId: null });
        const child = await store.createFolder(a, { name: "Child", parentId: root.id });
        expect(child.parentId).toBe(root.id);
        expect(await store.getFolder(a, root.id)).toEqual(root);
        expect((await store.listFolders(a)).map((f) => f.name).sort()).toEqual(["Child", "Root"]);
        const renamed = await store.renameFolder(a, root.id, "Renamed");
        expect(renamed?.name).toBe("Renamed");
      });

      it("sets the parent, including back to the root", async () => {
        const x = await store.createFolder(a, { name: "x", parentId: null });
        const y = await store.createFolder(a, { name: "y", parentId: null });
        expect((await store.setFolderParent(a, x.id, y.id))?.parentId).toBe(y.id);
        expect((await store.setFolderParent(a, x.id, null))?.parentId).toBeNull();
      });

      it("reports content and deletes the whole subtree", async () => {
        const root = await store.createFolder(a, { name: "r", parentId: null });
        expect(await store.folderHasContent(a, root.id)).toBe(false);
        const sub = await store.createFolder(a, { name: "s", parentId: root.id });
        expect(await store.folderHasContent(a, root.id)).toBe(true);
        const d = await store.createDiagram(a, diagramInput({ folderId: sub.id }));
        expect(await store.deleteFolder(a, root.id)).toBe(true);
        expect(await store.getFolder(a, sub.id)).toBeNull();
        expect(await store.getDiagram(a, d.id)).toBeNull();
        expect(await store.deleteFolder(a, root.id)).toBe(false);
      });

      it("counts a diagram as content", async () => {
        const f = await store.createFolder(a, { name: "f", parentId: null });
        await store.createDiagram(a, diagramInput({ folderId: f.id }));
        expect(await store.folderHasContent(a, f.id)).toBe(true);
      });

      it("hides one user's folders from another", async () => {
        const f = await store.createFolder(a, { name: "mine", parentId: null });
        expect(await store.listFolders(b)).toEqual([]);
        expect(await store.getFolder(b, f.id)).toBeNull();
        expect(await store.renameFolder(b, f.id, "x")).toBeNull();
        expect(await store.setFolderParent(b, f.id, null)).toBeNull();
        expect(await store.folderHasContent(b, f.id)).toBe(false);
        expect(await store.deleteFolder(b, f.id)).toBe(false);
        expect((await store.getFolder(a, f.id))?.name).toBe("mine");
      });
    });

    describe("search", () => {
      it("matches title or source, case-insensitively, scoped to the user", async () => {
        await store.createDiagram(a, diagramInput({ title: "Checkout Flow", source: "x" }));
        await store.createDiagram(a, diagramInput({ title: "Other", source: "Payment -> Bank" }));
        await store.createDiagram(a, diagramInput({ title: "Nope", source: "y" }));
        await store.createDiagram(b, diagramInput({ title: "checkout b", source: "payment" }));
        const titles = async (q: string) =>
          (await store.searchDiagrams(a, q, 10)).map((d) => d.title).sort();
        expect(await titles("checkout")).toEqual(["Checkout Flow"]);
        expect(await titles("PAYMENT")).toEqual(["Other"]);
        expect(await titles("zzz")).toEqual([]);
        expect((await store.searchDiagrams(b, "checkout", 10)).map((d) => d.title)).toEqual([
          "checkout b",
        ]);
      });

      it("treats wildcards literally and honours the limit", async () => {
        await store.createDiagram(a, diagramInput({ title: "100% done", source: "x" }));
        await store.createDiagram(a, diagramInput({ title: "plain", source: "x" }));
        expect((await store.searchDiagrams(a, "%", 10)).map((d) => d.title)).toEqual(["100% done"]);
        expect((await store.searchDiagrams(a, "_", 10)).length).toBe(0);
        expect((await store.searchDiagrams(a, "x", 1)).length).toBe(1);
      });
    });

    describe("diagrams", () => {
      it("creates at version 1 with the default format and one revision", async () => {
        const d = await store.createDiagram(a, diagramInput());
        expect(d).toMatchObject({ version: 1, format: "plantuml", themeId: null, folderId: null });
        expect(await store.getDiagram(a, d.id)).toEqual(d);
        const revs = await store.listRevisions(a, d.id);
        expect(revs?.map((r) => r.version)).toEqual([1]);
      });

      it("lists summaries without source, filtered by folder", async () => {
        const f = await store.createFolder(a, { name: "f", parentId: null });
        await store.createDiagram(a, diagramInput({ title: "in", folderId: f.id }));
        await store.createDiagram(a, diagramInput({ title: "root" }));
        const all = await store.listDiagrams(a);
        expect(all).toHaveLength(2);
        expect(all[0]).not.toHaveProperty("source");
        expect((await store.listDiagrams(a, { folderId: f.id })).map((d) => d.title)).toEqual([
          "in",
        ]);
        expect((await store.listDiagrams(a, { folderId: null })).map((d) => d.title)).toEqual([
          "root",
        ]);
      });

      it("saves with the current version, bumps it and writes a revision", async () => {
        const d = await store.createDiagram(a, diagramInput());
        const res = await store.updateDiagram(a, d.id, {
          expectedVersion: 1,
          title: "New",
          source: "v2",
        });
        expect(res.status).toBe("ok");
        if (res.status !== "ok") return;
        expect(res.diagram).toMatchObject({ version: 2, title: "New", source: "v2" });
        expect((await store.listRevisions(a, d.id))?.map((r) => r.version)).toEqual([2, 1]);
        expect((await store.getRevision(a, d.id, 1))?.source).toBe("@startuml\n@enduml");
        expect((await store.getRevision(a, d.id, 2))?.source).toBe("v2");
      });

      it("leaves a partial save's other fields alone and can clear the theme", async () => {
        const d = await store.createDiagram(a, diagramInput({ themeId: "dark" }));
        const res = await store.updateDiagram(a, d.id, { expectedVersion: 1, title: "T" });
        expect(res.status === "ok" && res.diagram).toMatchObject({
          source: d.source,
          themeId: "dark",
        });
        const cleared = await store.updateDiagram(a, d.id, { expectedVersion: 2, themeId: null });
        expect(cleared.status === "ok" && cleared.diagram.themeId).toBeNull();
      });

      it("refuses a stale expectedVersion and changes nothing", async () => {
        const d = await store.createDiagram(a, diagramInput());
        await store.updateDiagram(a, d.id, { expectedVersion: 1, source: "v2" });
        const stale = await store.updateDiagram(a, d.id, { expectedVersion: 1, source: "lost" });
        expect(stale).toEqual({ status: "conflict", currentVersion: 2 });
        expect((await store.getDiagram(a, d.id))?.source).toBe("v2");
        expect((await store.listRevisions(a, d.id))?.map((r) => r.version)).toEqual([2, 1]);
      });

      it("lets exactly one of two concurrent saves win", async () => {
        const d = await store.createDiagram(a, diagramInput());
        const results = await Promise.all([
          store.updateDiagram(a, d.id, { expectedVersion: 1, source: "one" }),
          store.updateDiagram(a, d.id, { expectedVersion: 1, source: "two" }),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual(["conflict", "ok"]);
        expect((await store.getDiagram(a, d.id))?.version).toBe(2);
      });

      it("moves between folders without a new version", async () => {
        const f = await store.createFolder(a, { name: "f", parentId: null });
        const d = await store.createDiagram(a, diagramInput());
        const moved = await store.moveDiagram(a, d.id, f.id);
        expect(moved).toMatchObject({ folderId: f.id, version: 1 });
        expect((await store.moveDiagram(a, d.id, null))?.folderId).toBeNull();
        expect((await store.listRevisions(a, d.id))?.length).toBe(1);
      });

      it("deletes with its revisions", async () => {
        const d = await store.createDiagram(a, diagramInput());
        expect(await store.deleteDiagram(a, d.id)).toBe(true);
        expect(await store.getDiagram(a, d.id)).toBeNull();
        expect(await store.listRevisions(a, d.id)).toBeNull();
        expect(await store.deleteDiagram(a, d.id)).toBe(false);
      });

      it("keeps at most MAX_REVISIONS, dropping the oldest", async () => {
        const d = await store.createDiagram(a, diagramInput());
        for (let v = 1; v <= MAX_REVISIONS + 4; v++) {
          const res = await store.updateDiagram(a, d.id, { expectedVersion: v, source: `s${v}` });
          expect(res.status).toBe("ok");
        }
        const revs = (await store.listRevisions(a, d.id)) ?? [];
        expect(revs).toHaveLength(MAX_REVISIONS);
        expect(revs[0]?.version).toBe(MAX_REVISIONS + 5);
        expect(await store.getRevision(a, d.id, 1)).toBeNull();
      });

      it("hides one user's diagrams and revisions from another", async () => {
        const d = await store.createDiagram(a, diagramInput());
        expect(await store.listDiagrams(b)).toEqual([]);
        expect(await store.getDiagram(b, d.id)).toBeNull();
        expect(await store.updateDiagram(b, d.id, { expectedVersion: 1, source: "x" })).toEqual({
          status: "not_found",
        });
        expect(await store.moveDiagram(b, d.id, null)).toBeNull();
        expect(await store.listRevisions(b, d.id)).toBeNull();
        expect(await store.getRevision(b, d.id, 1)).toBeNull();
        expect(await store.deleteDiagram(b, d.id)).toBe(false);
        expect((await store.getDiagram(a, d.id))?.version).toBe(1);
      });

      it("answers not_found for a missing diagram", async () => {
        const missing = "00000000-0000-4000-8000-000000000000";
        expect(await store.updateDiagram(a, missing, { expectedVersion: 1 })).toEqual({
          status: "not_found",
        });
      });
    });
  });
}
