import type { AccessToken } from "@diagrams/shared";
import { type NewAccessToken, TOUCH_INTERVAL_MS, type TokenStore } from "./token-store";

type Row = AccessToken & { tokenHash: string; userId: string };

function strip({ tokenHash: _, userId: __, ...token }: Row): AccessToken {
  return token;
}

/** In-memory token store for tests. */
export function createMemoryTokenStore(): TokenStore {
  const rows: Row[] = [];
  return {
    async create(userId, token: NewAccessToken) {
      const row: Row = {
        ...token,
        userId,
        createdAt: new Date().toISOString(),
        revokedAt: null,
        lastUsedAt: null,
      };
      rows.push(row);
      return strip(row);
    },
    async list(userId) {
      return rows
        .filter((r) => r.userId === userId)
        .reverse()
        .map(strip);
    },
    async revoke(userId, id) {
      const row = rows.find((r) => r.id === id && r.userId === userId);
      if (!row) return false;
      row.revokedAt ??= new Date().toISOString();
      return true;
    },
    async touch(id, at) {
      const row = rows.find((r) => r.id === id);
      if (!row) return;
      if (
        row.lastUsedAt === null ||
        Date.parse(row.lastUsedAt) < at.getTime() - TOUCH_INTERVAL_MS
      ) {
        row.lastUsedAt = at.toISOString();
      }
    },
    async findActive(tokenHash) {
      const row = rows.find((r) => r.tokenHash === tokenHash && r.revokedAt === null);
      return row ? { id: row.id, userId: row.userId } : null;
    },
  };
}
