import {
  type DiagramFormat,
  FORMAT_EXTENSIONS,
  formatForFileName,
  type ImportResult,
  MAX_SOURCE_LENGTH,
  THEMES,
} from "@diagrams/shared";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { LibraryService } from "./library";

export const MAX_ZIP_BYTES = 10 * 1024 * 1024;
export const MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
export const MAX_ENTRIES = 5000;
const MAX_NAME_LENGTH = 200;

export type TransferErrorKind = "invalid_archive" | "too_large";

export class TransferError extends Error {
  constructor(
    readonly kind: TransferErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const THEME_LINE = /^!theme\s+(\S+)\s*$/;

/** The theme preamble: `!theme <id>` right after `@startuml`, so the file renders the same elsewhere. */
export function withThemePreamble(source: string, themeId: string | null): string {
  // Only built-in themes are PlantUML names; a custom theme id means nothing outside this app.
  if (!themeId || !THEMES.some((t) => t.id === themeId) || /^\s*!theme\b/m.test(source))
    return source;
  const lines = source.split("\n");
  const start = lines.findIndex((l) => /^\s*@startuml\b/.test(l));
  if (start === -1) return source;
  lines.splice(start + 1, 0, `!theme ${themeId}`);
  return lines.join("\n");
}

/** Inverse of `withThemePreamble`: pulls the `!theme` line out and returns it as the theme id. */
export function splitThemePreamble(source: string): { source: string; themeId: string | null } {
  const lines = source.split("\n");
  const start = lines.findIndex((l) => /^\s*@startuml\b/.test(l));
  const next = lines[start + 1];
  const m = start === -1 || next === undefined ? null : THEME_LINE.exec(next.trim());
  const themeId = m?.[1];
  // An unknown name stays in the source as the file's own `!theme` line.
  if (!themeId || !THEMES.some((t) => t.id === themeId)) return { source, themeId: null };
  lines.splice(start + 1, 1);
  return { source: lines.join("\n"), themeId };
}

/** A name usable as one path segment: no separators or control characters, never `.` or `..`. */
export function safeSegment(name: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
  const cleaned = name.replace(/[/\\\u0000-\u001f]/g, "_").trim();
  return cleaned === "" || cleaned === "." || cleaned === ".." ? "_" : cleaned;
}

/** Splits a zip entry name into segments, or null when it could escape the target (traversal). */
function entrySegments(name: string): string[] | null {
  if (
    name.includes("\\") ||
    name.includes("\0") ||
    name.startsWith("/") ||
    /^[a-zA-Z]:/.test(name)
  ) {
    return null;
  }
  const parts = name.split("/");
  if (parts[parts.length - 1] === "") parts.pop(); // directory entry
  if (parts.some((p) => p === ".." || p === ".")) return null;
  return parts.filter((p) => p !== "");
}

/** Export and import of the whole library as a zip. No HTTP: bytes in, bytes out. */
export function createTransferService(library: LibraryService) {
  return {
    /** One file per diagram under folders that mirror the tree. Same-named siblings get `(2)`. */
    async exportZip(userId: string): Promise<Uint8Array> {
      const [folders, diagrams] = await Promise.all([
        library.listFolders(userId),
        library.listDiagrams(userId),
      ]);
      const byId = new Map(folders.map((f) => [f.id, f]));
      const used = new Set<string>();
      const unique = (path: string, ext: string) => {
        let candidate = `${path}${ext}`;
        for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${path} (${n})${ext}`;
        used.add(candidate.toLowerCase());
        return candidate;
      };

      const dirCache = new Map<string | null, string>();
      const dirOf = (id: string | null): string => {
        if (id === null) return "";
        const cached = dirCache.get(id);
        if (cached !== undefined) return cached;
        const f = byId.get(id);
        const dir = f ? `${dirOf(f.parentId)}${safeSegment(f.name)}/` : "";
        dirCache.set(id, dir);
        return dir;
      };

      const files: Record<string, Uint8Array> = {};
      for (const summary of diagrams) {
        const d = await library.getDiagram(userId, summary.id);
        const ext = `.${FORMAT_EXTENSIONS[d.format]}`;
        const path = unique(`${dirOf(d.folderId)}${safeSegment(d.title)}`, ext);
        files[path] = strToU8(withThemePreamble(d.source, d.themeId));
      }
      return zipSync(files);
    },

    /**
     * Creates folders and diagrams from the paths in the zip, for this user. A diagram whose folder
     * and title already exist is skipped, so importing the same zip twice adds nothing.
     * Files with an unknown extension are ignored; a traversal path or an oversized zip is refused.
     */
    async importZip(userId: string, data: Uint8Array): Promise<ImportResult> {
      if (data.byteLength > MAX_ZIP_BYTES) {
        throw new TransferError("too_large", "zip is too large");
      }
      let unpacked = 0;
      let entries = 0;
      let ignored = 0;
      let tooLarge: string | null = null;
      let unsafe: string | null = null;
      let files: Record<string, Uint8Array>;
      try {
        files = unzipSync(data, {
          // Runs on the central directory, before anything is inflated: bombs never expand.
          filter: (f) => {
            entries++;
            if (entrySegments(f.name) === null) unsafe = f.name;
            unpacked += f.originalSize;
            if (entries > MAX_ENTRIES) tooLarge = "zip has too many files";
            else if (unpacked > MAX_UNPACKED_BYTES) tooLarge = "zip expands to too much data";
            else if (f.originalSize > MAX_SOURCE_LENGTH && formatForFileName(f.name)) {
              tooLarge = `${f.name} is too large`;
            }
            const wanted = !f.name.endsWith("/") && formatForFileName(f.name) !== null;
            if (!wanted && !f.name.endsWith("/")) ignored++;
            return tooLarge === null && wanted;
          },
        });
      } catch {
        throw new TransferError("invalid_archive", "not a valid zip file");
      }
      if (unsafe) throw new TransferError("invalid_archive", `unsafe path in zip: ${unsafe}`);
      if (tooLarge) throw new TransferError("too_large", tooLarge);
      return this.importFiles(userId, files, ignored);
    },

    async importFiles(
      userId: string,
      files: Record<string, Uint8Array>,
      ignored: number,
    ): Promise<ImportResult> {
      const result: ImportResult = {
        foldersCreated: 0,
        diagramsCreated: 0,
        diagramsSkipped: 0,
        filesIgnored: ignored,
      };
      const planned: { dir: string[]; title: string; format: DiagramFormat; bytes: Uint8Array }[] =
        [];
      for (const [name, bytes] of Object.entries(files)) {
        const segments = entrySegments(name);
        if (!segments || segments.length === 0) {
          throw new TransferError("invalid_archive", `unsafe path in zip: ${name}`);
        }
        const format = formatForFileName(name);
        if (!format) {
          result.filesIgnored++;
          continue;
        }
        if (segments.some((s) => s.length > MAX_NAME_LENGTH)) {
          throw new TransferError("invalid_archive", `name too long: ${name}`);
        }
        const file = segments[segments.length - 1] as string;
        const title = file.slice(0, file.lastIndexOf(".")).trim();
        if (title === "" || segments.some((s) => s.trim() === "") || segments[0] === "__MACOSX") {
          result.filesIgnored++;
          continue;
        }
        planned.push({ dir: segments.slice(0, -1), title, format, bytes });
      }

      const folderIds = new Map<string, string>(); // "parentId/name" -> id
      for (const f of await library.listFolders(userId)) {
        const key = `${f.parentId ?? ""}/${f.name}`;
        if (!folderIds.has(key)) folderIds.set(key, f.id);
      }
      const existing = new Set(
        (await library.listDiagrams(userId)).map((d) => `${d.folderId ?? ""}/${d.title}`),
      );

      for (const p of planned) {
        let parent: string | null = null;
        for (const name of p.dir) {
          const key = `${parent ?? ""}/${name}`;
          let id: string = folderIds.get(key) ?? "";
          if (!id) {
            id = (await library.createFolder(userId, { name, parentId: parent })).id;
            folderIds.set(key, id);
            result.foldersCreated++;
          }
          parent = id;
        }
        const dKey = `${parent ?? ""}/${p.title}`;
        if (existing.has(dKey)) {
          result.diagramsSkipped++;
          continue;
        }
        const { source, themeId } = splitThemePreamble(strFromU8(p.bytes));
        await library.createDiagram(userId, {
          title: p.title,
          source,
          folderId: parent,
          format: p.format,
          themeId,
        });
        existing.add(dKey);
        result.diagramsCreated++;
      }
      return result;
    },
  };
}

export type TransferService = ReturnType<typeof createTransferService>;
