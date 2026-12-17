import type { ShareLink } from "@diagrams/shared";
import { and, count, desc, eq } from "drizzle-orm";
import type { createDb } from "../db/client";
import { shareLinks } from "../db/schema";
import type { ShareStore } from "./shares";

type Db = ReturnType<typeof createDb>["db"];

const toLink = (r: typeof shareLinks.$inferSelect): ShareLink => ({
  token: r.token,
  diagramId: r.diagramId,
  createdAt: r.createdAt.toISOString(),
});

export function createPgShareStore(db: Db): ShareStore {
  return {
    async insert(userId, diagramId, token) {
      const [row] = await db.insert(shareLinks).values({ userId, diagramId, token }).returning();
      return toLink(row as typeof shareLinks.$inferSelect);
    },
    async list(userId, diagramId) {
      const rows = await db
        .select()
        .from(shareLinks)
        .where(and(eq(shareLinks.userId, userId), eq(shareLinks.diagramId, diagramId)))
        .orderBy(desc(shareLinks.createdAt));
      return rows.map(toLink);
    },
    async revoke(userId, diagramId, token) {
      const rows = await db
        .delete(shareLinks)
        .where(
          and(
            eq(shareLinks.userId, userId),
            eq(shareLinks.diagramId, diagramId),
            eq(shareLinks.token, token),
          ),
        )
        .returning({ token: shareLinks.token });
      return rows.length > 0;
    },
    async countByUser(userId) {
      const [row] = await db
        .select({ n: count() })
        .from(shareLinks)
        .where(eq(shareLinks.userId, userId));
      return row?.n ?? 0;
    },
    async find(token) {
      const [row] = await db.select().from(shareLinks).where(eq(shareLinks.token, token));
      return row ? { userId: row.userId, diagramId: row.diagramId } : null;
    },
  };
}
