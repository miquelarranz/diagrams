import type { DiagramSummary, Folder } from "@diagrams/shared";

export type TreeNode =
  | { kind: "folder"; folder: Folder; children: TreeNode[] }
  | { kind: "diagram"; diagram: DiagramSummary };

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

/** Folders first, then diagrams, each sorted by name. Orphans (unknown parent) go to the root. */
export function buildTree(folders: Folder[], diagrams: DiagramSummary[]): TreeNode[] {
  const ids = new Set(folders.map((f) => f.id));
  const level = (parent: string | null): TreeNode[] => [
    ...folders
      .filter((f) => (f.parentId !== null && !ids.has(f.parentId) ? null : f.parentId) === parent)
      .sort((a, b) => byName(a.name, b.name))
      .map((folder): TreeNode => ({ kind: "folder", folder, children: level(folder.id) })),
    ...diagrams
      .filter((d) => (d.folderId !== null && !ids.has(d.folderId) ? null : d.folderId) === parent)
      .sort((a, b) => byName(a.title, b.title))
      .map((diagram): TreeNode => ({ kind: "diagram", diagram })),
  ];
  return level(null);
}

/** Whether `folderId` is `ancestorId` or lives inside it: a folder cannot move there. */
export function isInside(folders: Folder[], folderId: string | null, ancestorId: string): boolean {
  const parents = new Map(folders.map((f) => [f.id, f.parentId]));
  for (let cur = folderId; cur !== null; cur = parents.get(cur) ?? null) {
    if (cur === ancestorId) return true;
  }
  return false;
}
