import type { ChangeEvent } from "./events";

export interface LibrarySnapshot {
  folders: string[];
  diagrams: { id: string; version: number; folderId: string | null }[];
}

/** The change events that turn `before` into `after`. Pure, so the watcher stays thin. */
export function diffLibrary(before: LibrarySnapshot, after: LibrarySnapshot): ChangeEvent[] {
  const out: ChangeEvent[] = [];
  const oldFolders = new Set(before.folders);
  const newFolders = new Set(after.folders);
  for (const id of after.folders) {
    if (!oldFolders.has(id)) out.push({ type: "folder", action: "created", id });
  }
  for (const id of before.folders) {
    if (!newFolders.has(id)) out.push({ type: "folder", action: "deleted", id });
  }
  const old = new Map(before.diagrams.map((d) => [d.id, d]));
  const now = new Map(after.diagrams.map((d) => [d.id, d]));
  for (const d of after.diagrams) {
    const prev = old.get(d.id);
    if (!prev) {
      out.push({ type: "diagram", action: "created", id: d.id, version: d.version });
    } else if (prev.version !== d.version) {
      out.push({ type: "diagram", action: "updated", id: d.id, version: d.version });
    } else if (prev.folderId !== d.folderId) {
      out.push({ type: "diagram", action: "moved", id: d.id, version: d.version });
    }
  }
  for (const d of before.diagrams) {
    if (!now.has(d.id)) out.push({ type: "diagram", action: "deleted", id: d.id });
  }
  return out;
}
