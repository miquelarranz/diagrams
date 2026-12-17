import type { AccessToken } from "@diagrams/shared";
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { createDb } from "../db/client";
import { accessTokens } from "../db/schema";
import { type NewAccessToken, TOUCH_INTERVAL_MS, type TokenStore } from "./token-store";

type Row = typeof accessTokens.$inferSelect;

const toToken = (row: Row): AccessToken => ({
  id: row.id,
  name: row.name,
  createdAt: row.createdAt.toISOString(),
  revokedAt: row.revokedAt?.toISOString() ?? null,
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
});

export function createPgTokenStore(db: ReturnType<typeof createDb>["db"]): TokenStore {
  return {
    async create(userId, token: NewAccessToken) {
      const [row] = await db
        .insert(accessTokens)
        .values({ ...token, userId })
        .returning();
      if (!row) throw new Error("insert returned no row");
      return toToken(row);
    },
    async list(userId) {
      const rows = await db
        .select()
        .from(accessTokens)
        .where(eq(accessTokens.userId, userId))
        .orderBy(desc(accessTokens.createdAt));
      return rows.map(toToken);
    },
    async revoke(userId, id) {
      const rows = await db
        .update(accessTokens)
        .set({ revokedAt: sql`coalesce(${accessTokens.revokedAt}, now())` })
        .where(and(eq(accessTokens.id, id), eq(accessTokens.userId, userId)))
        .returning({ id: accessTokens.id });
      return rows.length > 0;
    },
    async touch(id, at) {
      await db
        .update(accessTokens)
        .set({ lastUsedAt: at })
        .where(
          and(
            eq(accessTokens.id, id),
            or(
              isNull(accessTokens.lastUsedAt),
              lt(accessTokens.lastUsedAt, new Date(at.getTime() - TOUCH_INTERVAL_MS)),
            ),
          ),
        );
    },
    async findActive(tokenHash) {
      const [row] = await db
        .select({ id: accessTokens.id, userId: accessTokens.userId })
        .from(accessTokens)
        .where(and(eq(accessTokens.tokenHash, tokenHash), isNull(accessTokens.revokedAt)))
        .limit(1);
      return row ?? null;
    },
  };
}
