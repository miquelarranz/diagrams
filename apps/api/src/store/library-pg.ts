import type { Diagram, DiagramSummary, Folder } from "@diagrams/shared";
import { and, desc, eq, ilike, isNull, lte, or, sql } from "drizzle-orm";
import type { createDb } from "../db/client";
import { diagramRevisions, diagrams, folders } from "../db/schema";
import { type LibraryStore, MAX_REVISIONS } from "./library";

type Db = ReturnType<typeof createDb>["db"];

const iso = (d: Date) => d.toISOString();
const toFolder = (r: typeof folders.$inferSelect): Folder => ({
  id: r.id,
  parentId: r.parentId,
  name: r.name,
  createdAt: iso(r.createdAt),
  updatedAt: iso(r.updatedAt),
});
const toSummary = (r: typeof diagrams.$inferSelect): DiagramSummary => ({
  id: r.id,
  folderId: r.folderId,
  title: r.title,
  format: r.format as Diagram["format"],
  version: r.version,
  themeId: r.themeId,
  style: r.style,
  createdAt: iso(r.createdAt),
  updatedAt: iso(r.updatedAt),
});
const toDiagram = (r: typeof diagrams.$inferSelect): Diagram => ({
  ...toSummary(r),
  source: r.source,
});

export function createPgLibraryStore(db: Db): LibraryStore {
  const folderWhere = (userId: string, id: string) =>
    and(eq(folders.userId, userId), eq(folders.id, id));
  const diagramWhere = (userId: string, id: string) =>
    and(eq(diagrams.userId, userId), eq(diagrams.id, id));

  type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
  /** Records the diagram's current state as a revision and drops the oldest past the cap. */
  async function writeRevision(tx: Tx, d: typeof diagrams.$inferSelect) {
    await tx.insert(diagramRevisions).values({
      userId: d.userId,
      diagramId: d.id,
      version: d.version,
      title: d.title,
      source: d.source,
      themeId: d.themeId,
      style: d.style,
    });
    await tx
      .delete(diagramRevisions)
      .where(
        and(
          eq(diagramRevisions.diagramId, d.id),
          lte(diagramRevisions.version, d.version - MAX_REVISIONS),
        ),
      );
  }

  return {
    async listFolders(userId) {
      const rows = await db.select().from(folders).where(eq(folders.userId, userId));
      return rows.map(toFolder);
    },
    async getFolder(userId, id) {
      const [row] = await db.select().from(folders).where(folderWhere(userId, id)).limit(1);
      return row ? toFolder(row) : null;
    },
    async createFolder(userId, input) {
      const [row] = await db
        .insert(folders)
        .values({ userId, name: input.name, parentId: input.parentId })
        .returning();
      if (!row) throw new Error("insert returned no row");
      return toFolder(row);
    },
    async renameFolder(userId, id, name) {
      const [row] = await db
        .update(folders)
        .set({ name, updatedAt: new Date() })
        .where(folderWhere(userId, id))
        .returning();
      return row ? toFolder(row) : null;
    },
    async setFolderParent(userId, id, parentId) {
      const [row] = await db
        .update(folders)
        .set({ parentId, updatedAt: new Date() })
        .where(folderWhere(userId, id))
        .returning();
      return row ? toFolder(row) : null;
    },
    async folderHasContent(userId, id) {
      const [child] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.userId, userId), eq(folders.parentId, id)))
        .limit(1);
      if (child) return true;
      const [diagram] = await db
        .select({ id: diagrams.id })
        .from(diagrams)
        .where(and(eq(diagrams.userId, userId), eq(diagrams.folderId, id)))
        .limit(1);
      return Boolean(diagram);
    },
    async deleteFolder(userId, id) {
      // Subfolders, diagrams and revisions go with it through ON DELETE CASCADE.
      const rows = await db
        .delete(folders)
        .where(folderWhere(userId, id))
        .returning({ id: folders.id });
      return rows.length > 0;
    },

    async listDiagrams(userId, filter) {
      const conditions = [eq(diagrams.userId, userId)];
      if (filter?.folderId === null) conditions.push(isNull(diagrams.folderId));
      else if (filter?.folderId !== undefined)
        conditions.push(eq(diagrams.folderId, filter.folderId));
      const rows = await db
        .select()
        .from(diagrams)
        .where(and(...conditions))
        .orderBy(desc(diagrams.updatedAt));
      return rows.map(toSummary);
    },
    async searchDiagrams(userId, query, limit) {
      // Escape LIKE wildcards so the query is matched literally.
      const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
      const rows = await db
        .select()
        .from(diagrams)
        .where(
          and(
            eq(diagrams.userId, userId),
            or(ilike(diagrams.title, pattern), ilike(diagrams.source, pattern)),
          ),
        )
        .orderBy(desc(diagrams.updatedAt))
        .limit(limit);
      return rows.map(toSummary);
    },
    async getDiagram(userId, id) {
      const [row] = await db.select().from(diagrams).where(diagramWhere(userId, id)).limit(1);
      return row ? toDiagram(row) : null;
    },
    async createDiagram(userId, input) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(diagrams)
          .values({ userId, version: 1, ...input })
          .returning();
        if (!row) throw new Error("insert returned no row");
        await writeRevision(tx, row);
        return toDiagram(row);
      });
    },
    async updateDiagram(userId, id, input) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(diagrams)
          .set({
            ...(input.title !== undefined && { title: input.title }),
            ...(input.source !== undefined && { source: input.source }),
            ...(input.themeId !== undefined && { themeId: input.themeId }),
            ...(input.style !== undefined && { style: input.style }),
            version: sql`${diagrams.version} + 1`,
            updatedAt: new Date(),
          })
          .where(and(diagramWhere(userId, id), eq(diagrams.version, input.expectedVersion)))
          .returning();
        if (row) {
          await writeRevision(tx, row);
          return { status: "ok" as const, diagram: toDiagram(row) };
        }
        const [current] = await tx
          .select({ version: diagrams.version })
          .from(diagrams)
          .where(diagramWhere(userId, id))
          .limit(1);
        return current
          ? { status: "conflict" as const, currentVersion: current.version }
          : { status: "not_found" as const };
      });
    },
    async moveDiagram(userId, id, folderId) {
      const [row] = await db
        .update(diagrams)
        .set({ folderId, updatedAt: new Date() })
        .where(diagramWhere(userId, id))
        .returning();
      return row ? toDiagram(row) : null;
    },
    async countDiagramsUsingTheme(userId, themeId) {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(diagrams)
        .where(and(eq(diagrams.userId, userId), eq(diagrams.themeId, themeId)));
      return row?.n ?? 0;
    },
    async deleteDiagram(userId, id) {
      const rows = await db
        .delete(diagrams)
        .where(diagramWhere(userId, id))
        .returning({ id: diagrams.id });
      return rows.length > 0;
    },

    async listRevisions(userId, diagramId) {
      const [d] = await db
        .select({ id: diagrams.id })
        .from(diagrams)
        .where(diagramWhere(userId, diagramId))
        .limit(1);
      if (!d) return null;
      const rows = await db
        .select()
        .from(diagramRevisions)
        .where(and(eq(diagramRevisions.userId, userId), eq(diagramRevisions.diagramId, diagramId)))
        .orderBy(desc(diagramRevisions.version));
      return rows.map((r) => ({ version: r.version, title: r.title, createdAt: iso(r.createdAt) }));
    },
    async getRevision(userId, diagramId, version) {
      const [r] = await db
        .select()
        .from(diagramRevisions)
        .where(
          and(
            eq(diagramRevisions.userId, userId),
            eq(diagramRevisions.diagramId, diagramId),
            eq(diagramRevisions.version, version),
          ),
        )
        .limit(1);
      return r
        ? {
            version: r.version,
            title: r.title,
            source: r.source,
            themeId: r.themeId,
            style: r.style,
            createdAt: iso(r.createdAt),
          }
        : null;
    },
  };
}
