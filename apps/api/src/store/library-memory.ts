import type { Diagram, Folder, Style } from "@diagrams/shared";
import { type LibraryStore, MAX_REVISIONS } from "./library";

type FolderRow = Folder & { userId: string };
type DiagramRow = Diagram & { userId: string };
type RevisionRow = {
  userId: string;
  diagramId: string;
  version: number;
  title: string;
  source: string;
  themeId: string | null;
  style: Style;
  createdAt: string;
};

const now = () => new Date().toISOString();
const strip = <T extends { userId: string }>({ userId: _, ...rest }: T) => rest;

/** In-memory store for tests. */
export function createMemoryLibraryStore(): LibraryStore {
  const folders = new Map<string, FolderRow>();
  const diagrams = new Map<string, DiagramRow>();
  const revisions: RevisionRow[] = [];

  const ownFolder = (u: string, id: string) => {
    const f = folders.get(id);
    return f && f.userId === u ? f : null;
  };
  const ownDiagram = (u: string, id: string) => {
    const d = diagrams.get(id);
    return d && d.userId === u ? d : null;
  };
  const writeRevision = (d: DiagramRow) => {
    revisions.push({
      userId: d.userId,
      diagramId: d.id,
      version: d.version,
      title: d.title,
      source: d.source,
      themeId: d.themeId,
      style: d.style ?? {},
      createdAt: now(),
    });
    const mine = revisions.filter((r) => r.diagramId === d.id);
    for (const r of mine.slice(0, Math.max(0, mine.length - MAX_REVISIONS))) {
      revisions.splice(revisions.indexOf(r), 1);
    }
  };
  const summary = ({ source: _, ...rest }: Diagram) => rest;

  return {
    async listFolders(u) {
      return [...folders.values()].filter((f) => f.userId === u).map(strip);
    },
    async getFolder(u, id) {
      const f = ownFolder(u, id);
      return f ? strip(f) : null;
    },
    async createFolder(u, input) {
      const t = now();
      const row: FolderRow = {
        id: crypto.randomUUID(),
        userId: u,
        createdAt: t,
        updatedAt: t,
        ...input,
      };
      folders.set(row.id, row);
      return strip(row);
    },
    async renameFolder(u, id, name) {
      const f = ownFolder(u, id);
      if (!f) return null;
      f.name = name;
      f.updatedAt = now();
      return strip(f);
    },
    async setFolderParent(u, id, parentId) {
      const f = ownFolder(u, id);
      if (!f) return null;
      f.parentId = parentId;
      f.updatedAt = now();
      return strip(f);
    },
    async folderHasContent(u, id) {
      if (!ownFolder(u, id)) return false;
      return (
        [...folders.values()].some((f) => f.userId === u && f.parentId === id) ||
        [...diagrams.values()].some((d) => d.userId === u && d.folderId === id)
      );
    },
    async deleteFolder(u, id) {
      if (!ownFolder(u, id)) return false;
      const doomed = new Set([id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const f of folders.values()) {
          if (f.parentId && doomed.has(f.parentId) && !doomed.has(f.id)) {
            doomed.add(f.id);
            grew = true;
          }
        }
      }
      for (const d of [...diagrams.values()]) {
        if (d.folderId && doomed.has(d.folderId)) removeDiagram(d.id);
      }
      for (const fid of doomed) folders.delete(fid);
      return true;
    },

    async listDiagrams(u, filter) {
      return [...diagrams.values()]
        .filter((d) => d.userId === u)
        .filter((d) => filter?.folderId === undefined || d.folderId === filter.folderId)
        .map((d) => summary(strip(d)));
    },
    async searchDiagrams(u, query, limit) {
      const q = query.toLowerCase();
      return [...diagrams.values()]
        .filter((d) => d.userId === u)
        .filter((d) => d.title.toLowerCase().includes(q) || d.source.toLowerCase().includes(q))
        .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
        .slice(0, limit)
        .map((d) => summary(strip(d)));
    },
    async getDiagram(u, id) {
      const d = ownDiagram(u, id);
      return d ? strip(d) : null;
    },
    async createDiagram(u, input) {
      const t = now();
      const row: DiagramRow = {
        id: crypto.randomUUID(),
        userId: u,
        version: 1,
        createdAt: t,
        updatedAt: t,
        ...input,
        style: { ...input.style },
      };
      diagrams.set(row.id, row);
      writeRevision(row);
      return strip(row);
    },
    async updateDiagram(u, id, input) {
      const d = ownDiagram(u, id);
      if (!d) return { status: "not_found" };
      if (d.version !== input.expectedVersion) {
        return { status: "conflict", currentVersion: d.version };
      }
      if (input.title !== undefined) d.title = input.title;
      if (input.source !== undefined) d.source = input.source;
      if (input.themeId !== undefined) d.themeId = input.themeId;
      if (input.style !== undefined) d.style = { ...input.style };
      d.version += 1;
      d.updatedAt = now();
      writeRevision(d);
      return { status: "ok", diagram: strip(d) };
    },
    async moveDiagram(u, id, folderId) {
      const d = ownDiagram(u, id);
      if (!d) return null;
      d.folderId = folderId;
      d.updatedAt = now();
      return strip(d);
    },
    async countDiagramsUsingTheme(u, themeId) {
      return [...diagrams.values()].filter((d) => d.userId === u && d.themeId === themeId).length;
    },
    async deleteDiagram(u, id) {
      if (!ownDiagram(u, id)) return false;
      removeDiagram(id);
      return true;
    },

    async listRevisions(u, diagramId) {
      if (!ownDiagram(u, diagramId)) return null;
      return revisions
        .filter((r) => r.diagramId === diagramId)
        .map(({ version, title, createdAt }) => ({ version, title, createdAt }))
        .sort((x, y) => y.version - x.version);
    },
    async getRevision(u, diagramId, version) {
      if (!ownDiagram(u, diagramId)) return null;
      const r = revisions.find((x) => x.diagramId === diagramId && x.version === version);
      return r
        ? {
            version: r.version,
            title: r.title,
            source: r.source,
            themeId: r.themeId,
            style: r.style,
            createdAt: r.createdAt,
          }
        : null;
    },
  };

  function removeDiagram(id: string) {
    diagrams.delete(id);
    for (let i = revisions.length - 1; i >= 0; i--) {
      if (revisions[i]?.diagramId === id) revisions.splice(i, 1);
    }
  }
}
