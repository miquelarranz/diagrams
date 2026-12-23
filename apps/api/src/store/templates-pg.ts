import type { Template } from "@diagrams/shared";
import { and, asc, eq, ne } from "drizzle-orm";
import type { createDb } from "../db/client";
import { templates } from "../db/schema";
import { DuplicateTemplateNameError, type TemplateStore } from "./templates";

type Db = ReturnType<typeof createDb>["db"];
type Row = typeof templates.$inferSelect;

const toTemplate = (r: Row): Template => ({
  builtin: false,
  id: r.id,
  name: r.name,
  format: r.format as Template["format"],
  title: r.title,
  source: r.source,
  isDefault: r.isDefault,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const UNIQUE_VIOLATION = "23505";
const isNameClash = (e: unknown): boolean => {
  for (let err = e as { code?: string; cause?: unknown } | undefined; err; ) {
    if (err.code === UNIQUE_VIOLATION) return true;
    err = err.cause as typeof err;
  }
  return false;
};

export function createPgTemplateStore(db: Db): TemplateStore {
  const mine = (userId: string, id: string) =>
    and(eq(templates.userId, userId), eq(templates.id, id));
  return {
    async list(userId) {
      const rows = await db
        .select()
        .from(templates)
        .where(eq(templates.userId, userId))
        .orderBy(asc(templates.name));
      return rows.map(toTemplate);
    },
    async get(userId, id) {
      const [row] = await db.select().from(templates).where(mine(userId, id));
      return row ? toTemplate(row) : null;
    },
    async getDefault(userId, format) {
      const [row] = await db
        .select()
        .from(templates)
        .where(
          and(
            eq(templates.userId, userId),
            eq(templates.format, format),
            eq(templates.isDefault, true),
          ),
        );
      return row ? toTemplate(row) : null;
    },
    async create(userId, input) {
      try {
        return await db.transaction(async (tx) => {
          if (input.isDefault) {
            await tx
              .update(templates)
              .set({ isDefault: false })
              .where(and(eq(templates.userId, userId), eq(templates.format, input.format)));
          }
          const [row] = await tx
            .insert(templates)
            .values({ userId, ...input, name: input.name.trim() })
            .returning();
          return toTemplate(row as Row);
        });
      } catch (e) {
        if (isNameClash(e)) throw new DuplicateTemplateNameError(input.name);
        throw e;
      }
    },
    async update(userId, id, input) {
      try {
        return await db.transaction(async (tx) => {
          const [current] = await tx.select().from(templates).where(mine(userId, id));
          if (!current) return null;
          if (input.isDefault) {
            await tx
              .update(templates)
              .set({ isDefault: false })
              .where(
                and(
                  eq(templates.userId, userId),
                  eq(templates.format, current.format),
                  ne(templates.id, id),
                ),
              );
          }
          const [row] = await tx
            .update(templates)
            .set({
              ...(input.name !== undefined && { name: input.name.trim() }),
              ...(input.title !== undefined && { title: input.title }),
              ...(input.source !== undefined && { source: input.source }),
              ...(input.isDefault !== undefined && { isDefault: input.isDefault }),
              updatedAt: new Date(),
            })
            .where(mine(userId, id))
            .returning();
          return row ? toTemplate(row) : null;
        });
      } catch (e) {
        if (isNameClash(e)) throw new DuplicateTemplateNameError(input.name ?? "");
        throw e;
      }
    },
    async delete(userId, id) {
      const rows = await db
        .delete(templates)
        .where(mine(userId, id))
        .returning({ id: templates.id });
      return rows.length > 0;
    },
  };
}
