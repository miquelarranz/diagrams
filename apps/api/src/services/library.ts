import type {
  CreateDiagramInput,
  CreateFolderInput,
  Diagram,
  DiagramSummary,
  Folder,
  Revision,
  RevisionSummary,
  UpdateDiagramInput,
} from "@diagrams/shared";
import { THEMES } from "@diagrams/shared";
import type { ChangeEvent, EventBus } from "../events";
import { assertBelowCap, assertWithinSize, type Limits } from "../limits";
import { InvalidNameError, type LibraryStore } from "../store/library";
import type { ThemeStore } from "../store/themes";

export type LibraryErrorKind =
  "not_found" | "conflict" | "cycle" | "not_empty" | "invalid_theme" | "invalid_name";

export class LibraryError extends Error {
  constructor(
    readonly kind: LibraryErrorKind,
    message: string,
  ) {
    super(message);
  }
}

export const SEARCH_LIMIT = 20;

/** Turns a store's `InvalidNameError` into a `LibraryError` (422) for every store method. */
function nameChecked(store: LibraryStore): LibraryStore {
  return new Proxy(store, {
    get(target, prop, receiver) {
      const fn = Reflect.get(target, prop, receiver);
      if (typeof fn !== "function") return fn;
      return async (...args: unknown[]) => {
        try {
          return await fn.apply(target, args);
        } catch (err) {
          if (err instanceof InvalidNameError) throw new LibraryError("invalid_name", err.message);
          throw err;
        }
      };
    },
  });
}

const notFound = (what: string) => new LibraryError("not_found", `${what} not found`);

/** Business rules for folders and diagrams. No HTTP, no SQL. Every call is for one user. */
export function createLibraryService(
  rawStore: LibraryStore,
  limits?: Limits,
  themes?: ThemeStore,
  events?: EventBus,
) {
  const emit = (userId: string, event: ChangeEvent) => events?.publish(userId, event);
  const store = nameChecked(rawStore);
  const checkSize = (source: string | undefined) => {
    if (limits && source !== undefined)
      assertWithinSize(limits, "maxSourceBytes", Buffer.byteLength(source, "utf8"));
  };
  /** A theme set on a diagram is a built-in, or the user's own and of the diagram's format. */
  async function requireTheme(userId: string, themeId: string | null | undefined, format: string) {
    if (!themeId) return;
    const builtin = THEMES.find((t) => t.id === themeId);
    if (!builtin && !themes) return;
    const t = builtin ?? (await themes?.get(userId, themeId));
    if (!t) throw new LibraryError("invalid_theme", "theme not found");
    if (t.format !== format) {
      throw new LibraryError("invalid_theme", `theme is for ${t.format}, not ${format}`);
    }
  }

  async function requireFolder(userId: string, id: string | null) {
    if (id === null) return;
    if (!(await store.getFolder(userId, id))) throw notFound("folder");
  }

  async function requireDiagram(userId: string, id: string): Promise<Diagram> {
    const d = await store.getDiagram(userId, id);
    if (!d) throw notFound("diagram");
    return d;
  }

  return {
    listFolders: (userId: string): Promise<Folder[]> => store.listFolders(userId),

    async createFolder(userId: string, input: CreateFolderInput): Promise<Folder> {
      await requireFolder(userId, input.parentId);
      const folder = await store.createFolder(userId, input);
      emit(userId, { type: "folder", action: "created", id: folder.id });
      return folder;
    },

    async renameFolder(userId: string, id: string, name: string): Promise<Folder> {
      const folder = await store.renameFolder(userId, id, name);
      if (!folder) throw notFound("folder");
      emit(userId, { type: "folder", action: "updated", id });
      return folder;
    },

    /** Refuses a move into the folder itself or any of its descendants. */
    async moveFolder(userId: string, id: string, parentId: string | null): Promise<Folder> {
      const all = await store.listFolders(userId);
      const byId = new Map(all.map((f) => [f.id, f]));
      if (!byId.has(id)) throw notFound("folder");
      if (parentId !== null && !byId.has(parentId)) throw notFound("folder");
      // Walk up from the new parent: meeting `id` on the way means it is inside the moved folder.
      const seen = new Set<string>();
      for (
        let cur = parentId;
        cur !== null && !seen.has(cur);
        cur = byId.get(cur)?.parentId ?? null
      ) {
        if (cur === id) throw new LibraryError("cycle", "a folder cannot be moved into itself");
        seen.add(cur);
      }
      const moved = await store.setFolderParent(userId, id, parentId);
      if (!moved) throw notFound("folder");
      emit(userId, { type: "folder", action: "moved", id });
      return moved;
    },

    /** A folder with content is only deleted when `confirm` is true (then everything inside goes). */
    async deleteFolder(userId: string, id: string, confirm: boolean): Promise<void> {
      if (!(await store.getFolder(userId, id))) throw notFound("folder");
      if (!confirm && (await store.folderHasContent(userId, id))) {
        throw new LibraryError("not_empty", "folder is not empty; pass confirm=true to delete it");
      }
      await store.deleteFolder(userId, id);
      emit(userId, { type: "folder", action: "deleted", id });
    },

    /** Blank queries match nothing. */
    async searchDiagrams(userId: string, query: string): Promise<DiagramSummary[]> {
      const q = query.trim();
      return q ? store.searchDiagrams(userId, q, SEARCH_LIMIT) : [];
    },

    async listDiagrams(
      userId: string,
      filter?: { folderId?: string | null },
    ): Promise<DiagramSummary[]> {
      if (filter?.folderId) await requireFolder(userId, filter.folderId);
      return store.listDiagrams(userId, filter);
    },

    getDiagram: requireDiagram,

    async createDiagram(userId: string, input: CreateDiagramInput): Promise<Diagram> {
      await requireFolder(userId, input.folderId);
      checkSize(input.source);
      if (limits) {
        assertBelowCap(limits, "maxDiagrams", (await store.listDiagrams(userId)).length);
      }
      await requireTheme(userId, input.themeId, input.format);
      const d = await store.createDiagram(userId, input);
      emit(userId, { type: "diagram", action: "created", id: d.id, version: d.version });
      return d;
    },

    /** A stale `expectedVersion` throws `conflict` and changes nothing. */
    async saveDiagram(userId: string, id: string, input: UpdateDiagramInput): Promise<Diagram> {
      checkSize(input.source);
      if (input.themeId) {
        const d = await store.getDiagram(userId, id);
        if (d) await requireTheme(userId, input.themeId, d.format);
      }
      if (limits) {
        // Every save adds a revision. A missing diagram (null) falls through to not_found.
        const revs = await store.listRevisions(userId, id);
        if (revs) assertBelowCap(limits, "maxRevisionsPerDiagram", revs.length);
      }
      const res = await store.updateDiagram(userId, id, input);
      if (res.status === "not_found") throw notFound("diagram");
      if (res.status === "conflict") {
        throw new LibraryError(
          "conflict",
          `diagram is at version ${res.currentVersion}, you saved against ${input.expectedVersion}`,
        );
      }
      emit(userId, {
        type: "diagram",
        action: "updated",
        id,
        version: res.diagram.version,
      });
      return res.diagram;
    },

    async moveDiagram(userId: string, id: string, folderId: string | null): Promise<Diagram> {
      await requireFolder(userId, folderId);
      const d = await store.moveDiagram(userId, id, folderId);
      if (!d) throw notFound("diagram");
      emit(userId, { type: "diagram", action: "moved", id, version: d.version });
      return d;
    },

    async deleteDiagram(userId: string, id: string): Promise<void> {
      if (!(await store.deleteDiagram(userId, id))) throw notFound("diagram");
      emit(userId, { type: "diagram", action: "deleted", id });
    },

    async listRevisions(userId: string, diagramId: string): Promise<RevisionSummary[]> {
      const revs = await store.listRevisions(userId, diagramId);
      if (!revs) throw notFound("diagram");
      return revs;
    },

    async getRevision(userId: string, diagramId: string, version: number): Promise<Revision> {
      const rev = await store.getRevision(userId, diagramId, version);
      if (!rev) throw notFound("revision");
      return rev;
    },

    /** Restoring is a normal save of the old content, so history only grows forward. */
    async restoreRevision(
      userId: string,
      diagramId: string,
      version: number,
      expectedVersion: number,
    ): Promise<Diagram> {
      const rev = await this.getRevision(userId, diagramId, version);
      // A revision may name a theme that was deleted since; restore it without a theme then.
      const themeId =
        rev.themeId &&
        themes &&
        !THEMES.some((t) => t.id === rev.themeId) &&
        !(await themes.get(userId, rev.themeId))
          ? null
          : rev.themeId;
      return this.saveDiagram(userId, diagramId, {
        expectedVersion,
        title: rev.title,
        source: rev.source,
        themeId,
        style: rev.style ?? {},
      });
    },
  };
}

export type LibraryService = ReturnType<typeof createLibraryService>;
