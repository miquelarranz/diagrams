import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createEventBus } from "./events";
import { tempData } from "./store/fs-store-test-helpers";
import { createFsLibraryStore } from "./store/library-fs";
import { watchDataDir } from "./watcher";
import { diffLibrary } from "./watcher-diff";

const make = tempData();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const d = (id: string, version: number, folderId: string | null = null) => ({
  id,
  version,
  folderId,
});

describe("diffLibrary", () => {
  it("reports created, updated, moved and deleted diagrams and folders", () => {
    const before = { folders: ["f1", "f2"], diagrams: [d("a", 1), d("b", 1), d("c", 1)] };
    const after = {
      folders: ["f2", "f3"],
      diagrams: [d("a", 2), d("c", 1, "f2"), d("e", 1)],
    };
    expect(diffLibrary(before, after)).toEqual([
      { type: "folder", action: "created", id: "f3" },
      { type: "folder", action: "deleted", id: "f1" },
      { type: "diagram", action: "updated", id: "a", version: 2 },
      { type: "diagram", action: "moved", id: "c", version: 1 },
      { type: "diagram", action: "created", id: "e", version: 1 },
      { type: "diagram", action: "deleted", id: "b" },
    ]);
  });

  it("reports nothing when nothing changed", () => {
    const s = { folders: ["f"], diagrams: [d("a", 1)] };
    expect(diffLibrary(s, s)).toEqual([]);
  });
});

describe("watchDataDir", () => {
  async function setup() {
    const { root, owner } = await make();
    const store = createFsLibraryStore(root, owner);
    const bus = createEventBus();
    const events: { type: string; action: string; id: string; version?: number }[] = [];
    bus.subscribe(owner, (e) => events.push(e));
    const watcher = await watchDataDir({ root, store, userId: owner, bus, debounceMs: 40 });
    return { root, owner, store, events, stop: watcher.close };
  }

  it("emits an update when a .puml file is edited on disk", async () => {
    const { root, store, owner, events, stop } = await setup();
    await writeFile(path.join(root, "a.puml"), "@startuml\nA -> B\n@enduml");
    await wait(400);
    const [a] = await store.listDiagrams(owner);
    events.length = 0;
    await writeFile(path.join(root, "a.puml"), "@startuml\nA -> C\n@enduml");
    await wait(400);
    expect(events).toEqual([{ type: "diagram", action: "updated", id: a?.id, version: 2 }]);
    await stop();
  });

  it("emits created and deleted for new and removed files and folders", async () => {
    const { root, events, stop } = await setup();
    await mkdir(path.join(root, "arch"));
    await writeFile(path.join(root, "arch/x.puml"), "@startuml\n@enduml");
    await wait(400);
    expect(events.map((e) => `${e.type}:${e.action}`).sort()).toEqual([
      "diagram:created",
      "folder:created",
    ]);
    events.length = 0;
    await rm(path.join(root, "arch"), { recursive: true });
    await wait(400);
    expect(events.map((e) => `${e.type}:${e.action}`).sort()).toEqual([
      "diagram:deleted",
      "folder:deleted",
    ]);
    await stop();
  });

  it("treats a renamed file as delete plus create and ignores dot entries and other files", async () => {
    const { root, events, stop } = await setup();
    await writeFile(path.join(root, "a.puml"), "@startuml\n@enduml");
    await wait(400);
    events.length = 0;
    await writeFile(path.join(root, "notes.txt"), "x");
    await mkdir(path.join(root, ".hidden"));
    await writeFile(path.join(root, ".hidden/y.puml"), "x");
    await wait(300);
    expect(events).toEqual([]);
    await rename(path.join(root, "a.puml"), path.join(root, "b.puml"));
    await wait(400);
    expect(events.map((e) => e.action).sort()).toEqual(["created", "deleted"]);
    await stop();
  });

  it("stops emitting after close", async () => {
    const { root, events, stop } = await setup();
    await stop();
    await writeFile(path.join(root, "z.puml"), "@startuml\n@enduml");
    await wait(300);
    expect(events).toEqual([]);
  });
});
