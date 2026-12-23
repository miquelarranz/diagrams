import { mkdir, readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createLibraryService } from "../services/library";
import { tempData } from "./fs-store-test-helpers";
import { InvalidNameError } from "./library";
import { libraryStoreContract } from "./library-contract";
import { createFsLibraryStore } from "./library-fs";

const make = tempData();

libraryStoreContract("filesystem", async () => {
  const { root, owner, newUser } = await make();
  return { store: createFsLibraryStore(root, owner), newUser };
});

const input = (over: Record<string, unknown> = {}) => ({
  title: "Flow",
  source: "@startuml\n@enduml",
  folderId: null,
  format: "plantuml" as "plantuml" | "mermaid",
  themeId: null,
  ...over,
});

describe("filesystem library store", () => {
  it("shows folders and .puml files already in the data folder", async () => {
    const { root, owner } = await make();
    await mkdir(path.join(root, "arch/deep"), { recursive: true });
    await writeFile(path.join(root, "arch/overview.puml"), "@startuml\nA -> B\n@enduml");
    await writeFile(path.join(root, "top.puml"), "@startuml\n@enduml");
    await writeFile(path.join(root, "notes.txt"), "ignored");
    await mkdir(path.join(root, ".hidden"));
    const store = createFsLibraryStore(root, owner);
    const folders = await store.listFolders(owner);
    const arch = folders.find((f) => f.name === "arch");
    expect(folders.map((f) => f.name).sort()).toEqual(["arch", "deep"]);
    expect(folders.find((f) => f.name === "deep")?.parentId).toBe(arch?.id);
    const all = await store.listDiagrams(owner);
    expect(all.map((d) => d.title).sort()).toEqual(["overview", "top"]);
    const overview = all.find((d) => d.title === "overview");
    expect(overview).toMatchObject({ folderId: arch?.id, version: 1 });
    expect((await store.getDiagram(owner, overview?.id ?? ""))?.source).toContain("A -> B");
    // Ids are stable across calls.
    expect((await store.listDiagrams(owner)).find((d) => d.title === "overview")?.id).toBe(
      overview?.id,
    );
  });

  it("shows .mmd files already in the data folder as Mermaid diagrams", async () => {
    const { root, owner } = await make();
    await writeFile(path.join(root, "flow.mmd"), "flowchart LR");
    await writeFile(path.join(root, "flow.puml"), "@startuml\n@enduml");
    const store = createFsLibraryStore(root, owner);
    const all = await store.listDiagrams(owner);
    expect(all.map((d) => [d.title, d.format]).sort()).toEqual([
      ["flow", "mermaid"],
      ["flow", "plantuml"],
    ]);
  });

  it("writes a Mermaid diagram as <title>.mmd and keeps the extension on rename", async () => {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    const d = await store.createDiagram(
      owner,
      input({ title: "Auth", format: "mermaid", source: "flowchart LR" }),
    );
    expect(await readFile(path.join(root, "Auth.mmd"), "utf8")).toBe("flowchart LR");
    await store.updateDiagram(owner, d.id, { expectedVersion: 1, title: "Login" });
    expect(await readFile(path.join(root, "Login.mmd"), "utf8")).toBe("flowchart LR");
  });

  it("writes plain files: folder is a directory, diagram is <title>.puml", async () => {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    const f = await store.createFolder(owner, { name: "docs", parentId: null });
    const d = await store.createDiagram(owner, input({ title: "Auth", folderId: f.id }));
    expect(await readFile(path.join(root, "docs/Auth.puml"), "utf8")).toBe(d.source);
    await store.updateDiagram(owner, d.id, { expectedVersion: 1, title: "Login", source: "v2" });
    expect(await readFile(path.join(root, "docs/Login.puml"), "utf8")).toBe("v2");
    await store.renameFolder(owner, f.id, "guides");
    await store.setFolderParent(owner, f.id, null);
    expect((await store.getDiagram(owner, d.id))?.source).toBe("v2");
    expect(await readdir(path.join(root, "guides"))).toEqual(["Login.puml"]);
  });

  it("keeps ids and diagrams across store instances", async () => {
    const { root, owner } = await make();
    const d = await createFsLibraryStore(root, owner).createDiagram(owner, input());
    const again = await createFsLibraryStore(root, owner).getDiagram(owner, d.id);
    expect(again).toEqual(d);
  });

  it("reads an index and history written before diagrams had a style", async () => {
    const { root, owner } = await make();
    const d = await createFsLibraryStore(root, owner).createDiagram(owner, input());
    for (const file of ["index.json", `history/${d.id}/1.json`]) {
      const full = path.join(root, ".diagrams", file);
      const text = await readFile(full, "utf8");
      await writeFile(
        full,
        JSON.stringify(JSON.parse(text, (k, v) => (k === "style" ? undefined : v))),
      );
    }
    const store = createFsLibraryStore(root, owner);
    expect((await store.getDiagram(owner, d.id))?.style).toEqual({});
    expect((await store.getRevision(owner, d.id, 1))?.style).toEqual({});
  });

  it("treats an edit made outside the app as a new version", async () => {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    const d = await store.createDiagram(owner, input());
    const file = path.join(root, "Flow.puml");
    await writeFile(file, "edited elsewhere");
    const later = new Date(Date.now() + 5000);
    await utimes(file, later, later);
    const seen = await store.getDiagram(owner, d.id);
    expect(seen).toMatchObject({ version: 2, source: "edited elsewhere" });
    const stale = await store.updateDiagram(owner, d.id, { expectedVersion: 1, source: "x" });
    expect(stale).toEqual({ status: "conflict", currentVersion: 2 });
  });

  it("forgets files deleted outside the app", async () => {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    const d = await store.createDiagram(owner, input());
    await (await import("node:fs/promises")).rm(path.join(root, "Flow.puml"));
    expect(await store.getDiagram(owner, d.id)).toBeNull();
    expect(await store.listDiagrams(owner)).toEqual([]);
  });

  it("gives duplicate titles a numbered file name", async () => {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    await store.createDiagram(owner, input());
    const second = await store.createDiagram(owner, input());
    expect(second.title).toBe("Flow (2)");
    expect((await readdir(root)).filter((n) => n.endsWith(".puml")).sort()).toEqual([
      "Flow (2).puml",
      "Flow.puml",
    ]);
  });

  it("keeps other users out of the data folder's own files", async () => {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    await store.createDiagram(owner, input());
    expect(await store.listDiagrams("someone-else")).toEqual([]);
    await store.createDiagram("someone-else", input({ title: "theirs" }));
    expect((await store.listDiagrams(owner)).map((d) => d.title)).toEqual(["Flow"]);
  });

  describe("path traversal", () => {
    const bad = [
      "../x",
      "..",
      ".",
      "a/b",
      "a\\b",
      "/etc/passwd",
      ".diagrams",
      ".hidden",
      "a\0b",
      "",
    ];
    for (const name of bad) {
      it(`rejects ${JSON.stringify(name)}`, async () => {
        const { root, owner } = await make();
        const store = createFsLibraryStore(root, owner);
        await expect(store.createFolder(owner, { name, parentId: null })).rejects.toBeInstanceOf(
          InvalidNameError,
        );
        await expect(store.createDiagram(owner, input({ title: name }))).rejects.toBeInstanceOf(
          InvalidNameError,
        );
        const f = await store.createFolder(owner, { name: "ok", parentId: null });
        await expect(store.renameFolder(owner, f.id, name)).rejects.toBeInstanceOf(
          InvalidNameError,
        );
        const d = await store.createDiagram(owner, input());
        await expect(
          store.updateDiagram(owner, d.id, { expectedVersion: 1, title: name }),
        ).rejects.toBeInstanceOf(InvalidNameError);
        // Nothing escaped and nothing changed.
        await expect(stat(path.join(root, "..", "x"))).rejects.toThrow();
        expect((await store.getDiagram(owner, d.id))?.version).toBe(1);
      });
    }

    it("rejects a user id that is not a plain token", async () => {
      const { root, owner } = await make();
      const store = createFsLibraryStore(root, owner);
      await expect(store.listDiagrams("../../etc")).rejects.toBeInstanceOf(InvalidNameError);
    });

    it("ignores symlinks, so a link cannot lead out of the folder", async () => {
      const { root, owner } = await make();
      const outside = await make();
      await writeFile(path.join(outside.root, "secret.puml"), "secret");
      const { symlink } = await import("node:fs/promises");
      await symlink(outside.root, path.join(root, "link"));
      await symlink(path.join(outside.root, "secret.puml"), path.join(root, "s.puml"));
      const store = createFsLibraryStore(root, owner);
      expect(await store.listDiagrams(owner)).toEqual([]);
      expect(await store.listFolders(owner)).toEqual([]);
    });

    it("the service answers 422-style invalid_name", async () => {
      const { root, owner } = await make();
      const service = createLibraryService(createFsLibraryStore(root, owner));
      await expect(
        service.createFolder(owner, { name: "../x", parentId: null }),
      ).rejects.toMatchObject({ kind: "invalid_name" });
    });
  });
});
