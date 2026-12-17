import { z } from "zod";

/** Diagram source formats. PlantUML is the only one for now; others will extend this enum. */
export const diagramFormatSchema = z.enum(["plantuml"]);
export type DiagramFormat = z.infer<typeof diagramFormatSchema>;
export const DEFAULT_DIAGRAM_FORMAT: DiagramFormat = "plantuml";

const name = z.string().trim().min(1).max(200);
const id = z.uuid();

export const folderSchema = z.object({
  id,
  parentId: id.nullable(),
  name,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Folder = z.infer<typeof folderSchema>;

export const createFolderSchema = z.object({ name, parentId: id.nullable().default(null) });
export type CreateFolderInput = z.infer<typeof createFolderSchema>;
export const renameFolderSchema = z.object({ name });
export const moveFolderSchema = z.object({ parentId: id.nullable() });

export const diagramSummarySchema = z.object({
  id,
  folderId: id.nullable(),
  title: name,
  format: diagramFormatSchema,
  version: z.number().int().positive(),
  themeId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DiagramSummary = z.infer<typeof diagramSummarySchema>;

export const diagramSchema = diagramSummarySchema.extend({ source: z.string() });
export type Diagram = z.infer<typeof diagramSchema>;

export const MAX_SOURCE_LENGTH = 1_000_000;
const source = z.string().max(MAX_SOURCE_LENGTH);

export const createDiagramSchema = z.object({
  title: name,
  source: source.default(""),
  folderId: id.nullable().default(null),
  format: diagramFormatSchema.default(DEFAULT_DIAGRAM_FORMAT),
  themeId: z.string().min(1).max(100).nullable().default(null),
});
export type CreateDiagramInput = z.infer<typeof createDiagramSchema>;

/** A save: `expectedVersion` is the version the client last saw. Stale means 409. */
export const updateDiagramSchema = z.object({
  expectedVersion: z.number().int().positive(),
  title: name.optional(),
  source: source.optional(),
  themeId: z.string().min(1).max(100).nullable().optional(),
});
export type UpdateDiagramInput = z.infer<typeof updateDiagramSchema>;

export const moveDiagramSchema = z.object({ folderId: id.nullable() });
export const restoreRevisionSchema = z.object({ expectedVersion: z.number().int().positive() });

export const revisionSummarySchema = z.object({
  version: z.number().int().positive(),
  title: z.string(),
  createdAt: z.string(),
});
export type RevisionSummary = z.infer<typeof revisionSummarySchema>;
export const revisionSchema = revisionSummarySchema.extend({
  source: z.string(),
  themeId: z.string().nullable(),
});
export type Revision = z.infer<typeof revisionSchema>;
