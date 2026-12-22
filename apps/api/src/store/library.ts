import type {
  Diagram,
  DiagramSummary,
  Folder,
  Revision,
  RevisionSummary,
  Style,
  UpdateDiagramInput,
} from "@diagrams/shared";

/** A folder or diagram name the store cannot use (the filesystem store: path separators, `..`). */
export class InvalidNameError extends Error {}

/** Revisions kept per diagram; saving past this drops the oldest. */
export const MAX_REVISIONS = 50;

export type UpdateResult =
  | { status: "ok"; diagram: Diagram }
  | { status: "not_found" }
  | { status: "conflict"; currentVersion: number };

/**
 * Persistence for folders, diagrams and revisions. Every method takes the signed-in user's id and
 * only ever sees that user's rows: another user's id behaves like a missing one. Implementations
 * must pass the shared contract suite (`library-contract.ts`). Referenced folders are assumed to
 * belong to the user; the service checks that before calling.
 */
export interface LibraryStore {
  listFolders(userId: string): Promise<Folder[]>;
  getFolder(userId: string, id: string): Promise<Folder | null>;
  createFolder(userId: string, input: { name: string; parentId: string | null }): Promise<Folder>;
  renameFolder(userId: string, id: string, name: string): Promise<Folder | null>;
  /** Only sets the parent; the service rules out cycles. */
  setFolderParent(userId: string, id: string, parentId: string | null): Promise<Folder | null>;
  /** True when the folder has subfolders or diagrams. */
  folderHasContent(userId: string, id: string): Promise<boolean>;
  /** Deletes the folder with all subfolders and diagrams inside. False when not found. */
  deleteFolder(userId: string, id: string): Promise<boolean>;

  /** `folderId` undefined lists everything; null lists the root. */
  listDiagrams(userId: string, filter?: { folderId?: string | null }): Promise<DiagramSummary[]>;
  /** Diagrams whose title or source contains `query` (case-insensitive, literal), newest first. */
  searchDiagrams(userId: string, query: string, limit: number): Promise<DiagramSummary[]>;
  getDiagram(userId: string, id: string): Promise<Diagram | null>;
  /** Creates version 1 and its first revision. */
  createDiagram(
    userId: string,
    input: {
      title: string;
      source: string;
      folderId: string | null;
      format: Diagram["format"];
      themeId: string | null;
      /** Absent means empty. */
      style?: Style;
    },
  ): Promise<Diagram>;
  /** Applies the save only when `expectedVersion` is current; bumps the version, writes a revision. */
  updateDiagram(userId: string, id: string, input: UpdateDiagramInput): Promise<UpdateResult>;
  /** Changes the folder only: no version bump, no revision. */
  moveDiagram(userId: string, id: string, folderId: string | null): Promise<Diagram | null>;
  deleteDiagram(userId: string, id: string): Promise<boolean>;
  /** How many of the user's diagrams have this theme set as their own (not via the default). */
  countDiagramsUsingTheme(userId: string, themeId: string): Promise<number>;

  /** Newest first; null when the diagram does not exist. */
  listRevisions(userId: string, diagramId: string): Promise<RevisionSummary[] | null>;
  getRevision(userId: string, diagramId: string, version: number): Promise<Revision | null>;
}
