import { z } from "zod";
import { styleSchema } from "./style";

/** Diagram source formats. The API draws PlantUML; Mermaid is drawn in the browser. */
export const diagramFormatSchema = z.enum(["plantuml", "mermaid"]);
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
  /** The diagram's own style settings, over its theme; `{}` when it has none. */
  style: styleSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DiagramSummary = z.infer<typeof diagramSummarySchema>;

export const diagramSchema = diagramSummarySchema.extend({ source: z.string() });
export type Diagram = z.infer<typeof diagramSchema>;

/** What Mermaid draws at most: longer source or more edges is an error in the browser and in the API. */
export const MAX_MERMAID_SOURCE = 50_000;
export const MAX_MERMAID_EDGES = 500;
export const MAX_SOURCE_LENGTH = 1_000_000;
const source = z.string().max(MAX_SOURCE_LENGTH);

export const createDiagramSchema = z.object({
  title: name,
  source: source.default(""),
  folderId: id.nullable().default(null),
  format: diagramFormatSchema.default(DEFAULT_DIAGRAM_FORMAT),
  themeId: z.string().min(1).max(100).nullable().default(null),
  style: styleSchema.optional(),
});
export type CreateDiagramInput = z.infer<typeof createDiagramSchema>;

/** A save: `expectedVersion` is the version the client last saw. Stale means 409. */
export const updateDiagramSchema = z.object({
  expectedVersion: z.number().int().positive(),
  title: name.optional(),
  source: source.optional(),
  themeId: z.string().min(1).max(100).nullable().optional(),
  style: styleSchema.optional(),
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
  style: styleSchema.optional(),
});
export type Revision = z.infer<typeof revisionSchema>;

/** File extension (no dot) per format. Import reads the format from it, export writes it. */
export const FORMAT_EXTENSIONS: Record<DiagramFormat, string> = {
  plantuml: "puml",
  mermaid: "mmd",
};

/** The format for a file name, or null when its extension is unknown (such files are ignored). */
export function formatForFileName(fileName: string): DiagramFormat | null {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  for (const [format, e] of Object.entries(FORMAT_EXTENSIONS)) {
    if (e === ext) return format as DiagramFormat;
  }
  return null;
}

export const importResultSchema = z.object({
  foldersCreated: z.number().int().nonnegative(),
  diagramsCreated: z.number().int().nonnegative(),
  /** Diagrams already present (same folder, title and format): not imported again. */
  diagramsSkipped: z.number().int().nonnegative(),
  /** Files ignored because their extension is not a known format. */
  filesIgnored: z.number().int().nonnegative(),
});
export type ImportResult = z.infer<typeof importResultSchema>;
