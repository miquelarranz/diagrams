import type { ShareLink } from "@diagrams/shared";
import type { ShareStore } from "./shares";

/** In-memory store for tests. */
export function createMemoryShareStore(): ShareStore {
  const rows: (ShareLink & { userId: string })[] = [];
  const strip = ({ userId: _, ...link }: ShareLink & { userId: string }): ShareLink => link;
  return {
    async insert(userId, diagramId, token) {
      const row = { userId, diagramId, token, createdAt: new Date().toISOString() };
      rows.push(row);
      return strip(row);
    },
    async list(userId, diagramId) {
      return rows
        .filter((r) => r.userId === userId && r.diagramId === diagramId)
        .reverse()
        .map(strip);
    },
    async revoke(userId, diagramId, token) {
      const i = rows.findIndex(
        (r) => r.userId === userId && r.diagramId === diagramId && r.token === token,
      );
      if (i === -1) return false;
      rows.splice(i, 1);
      return true;
    },
    async countByUser(userId) {
      return rows.filter((r) => r.userId === userId).length;
    },
    async find(token) {
      const r = rows.find((x) => x.token === token);
      return r ? { userId: r.userId, diagramId: r.diagramId } : null;
    },
  };
}
