import type { Theme } from "@diagrams/shared";
import { and, asc, eq, ne } from "drizzle-orm";
import type { createDb } from "../db/client";
import { themes } from "../db/schema";
import type { ThemeStore } from "./themes";

type Db = ReturnType<typeof createDb>["db"];
type Row = typeof themes.$inferSelect;

const toTheme = (r: Row): Theme => ({
  builtin: false,
  id: r.id,
  name: r.name,
  format: r.format as Theme["format"],
  preamble: r.preamble,
  isDefault: r.isDefault,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export function createPgThemeStore(db: Db): ThemeStore {
  const mine = (userId: string, id: string) => and(eq(themes.userId, userId), eq(themes.id, id));
  return {
    async list(userId) {
      const rows = await db
        .select()
        .from(themes)
        .where(eq(themes.userId, userId))
        .orderBy(asc(themes.name));
      return rows.map(toTheme);
    },
    async get(userId, id) {
      const [row] = await db.select().from(themes).where(mine(userId, id));
      return row ? toTheme(row) : null;
    },
    async getDefault(userId, format) {
      const [row] = await db
        .select()
        .from(themes)
        .where(
          and(eq(themes.userId, userId), eq(themes.format, format), eq(themes.isDefault, true)),
        );
      return row ? toTheme(row) : null;
    },
    create(userId, input) {
      return db.transaction(async (tx) => {
        if (input.isDefault) {
          await tx
            .update(themes)
            .set({ isDefault: false })
            .where(and(eq(themes.userId, userId), eq(themes.format, input.format)));
        }
        const [row] = await tx
          .insert(themes)
          .values({ userId, ...input })
          .returning();
        return toTheme(row as Row);
      });
    },
    update(userId, id, input) {
      return db.transaction(async (tx) => {
        const [current] = await tx.select().from(themes).where(mine(userId, id));
        if (!current) return null;
        if (input.isDefault) {
          await tx
            .update(themes)
            .set({ isDefault: false })
            .where(
              and(eq(themes.userId, userId), eq(themes.format, current.format), ne(themes.id, id)),
            );
        }
        const [row] = await tx
          .update(themes)
          .set({
            ...(input.name !== undefined && { name: input.name }),
            ...(input.preamble !== undefined && { preamble: input.preamble }),
            ...(input.isDefault !== undefined && { isDefault: input.isDefault }),
            updatedAt: new Date(),
          })
          .where(mine(userId, id))
          .returning();
        return row ? toTheme(row) : null;
      });
    },
    async delete(userId, id) {
      const rows = await db.delete(themes).where(mine(userId, id)).returning({ id: themes.id });
      return rows.length > 0;
    },
  };
}
