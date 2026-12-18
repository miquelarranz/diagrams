import { watch } from "node:fs";
import type { EventBus } from "./events";
import type { LibraryStore } from "./store/library";
import { diffLibrary, type LibrarySnapshot } from "./watcher-diff";

export interface WatchOptions {
  root: string;
  store: LibraryStore;
  userId: string;
  bus: EventBus;
  /** Quiet time after the last file event before the folder is re-read. */
  debounceMs?: number;
}

async function snapshot(store: LibraryStore, userId: string): Promise<LibrarySnapshot> {
  // Listing is what makes the filesystem store pick up files changed outside the app.
  const [folders, diagrams] = await Promise.all([
    store.listFolders(userId),
    store.listDiagrams(userId),
  ]);
  return {
    folders: folders.map((f) => f.id),
    diagrams: diagrams.map((d) => ({ id: d.id, version: d.version, folderId: d.folderId })),
  };
}

/** Whether a change to this path can matter: dot entries (`.diagrams`) are the app's own state. */
const relevant = (rel: string | null) =>
  rel === null || !rel.split(/[\\/]/).some((part) => part.startsWith("."));

/**
 * Watches the local data folder and publishes the same change events as the API's own writes, so
 * edits made in an editor, by git or by an agent show up in open browsers. Events are batched
 * (`debounceMs`) and derived by comparing the library before and after, so the UI reacts to what
 * changed, never to raw file events.
 */
export async function watchDataDir(opts: WatchOptions): Promise<{ close: () => Promise<void> }> {
  const { root, store, userId, bus, debounceMs = 150 } = opts;
  let last = await snapshot(store, userId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let running: Promise<void> = Promise.resolve();

  const check = () => {
    running = running.then(async () => {
      if (closed) return;
      try {
        const next = await snapshot(store, userId);
        const events = diffLibrary(last, next);
        last = next;
        if (!closed) for (const e of events) bus.publish(userId, e);
      } catch (err) {
        console.error("watcher: could not read the data folder", err);
      }
    });
  };

  const watcher = watch(root, { recursive: true }, (_event, file) => {
    if (closed || !relevant(file ? String(file) : null)) return;
    clearTimeout(timer);
    timer = setTimeout(check, debounceMs);
  });
  watcher.on("error", (err) => console.error("watcher:", err));

  return {
    async close() {
      closed = true;
      clearTimeout(timer);
      watcher.close();
      await running;
    },
  };
}
