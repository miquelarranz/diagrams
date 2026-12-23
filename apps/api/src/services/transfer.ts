import {
  type DiagramFormat,
  FORMAT_EXTENSIONS,
  formatForFileName,
  type ImportResult,
  MAX_SOURCE_LENGTH,
  parsePreamble,
  STYLE_BLOCK_END,
  STYLE_BLOCK_START,
  type Style,
  styleToBlock,
  THEMES,
} from "@diagrams/shared";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { insertPreamble, preambleIndex } from "../render/preamble";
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

const STARTUML = /^\s*@startuml\b/;

/**
 * The source with its preamble written in, so the file renders the same elsewhere: `!theme <id>`,
 * then the marked style block. A styled source gets them where rendering puts them; a theme alone
 * is only written after `@startuml`.
 */
export function withDiagramPreamble(
  source: string,
  themeId: string | null,
  style: Style = {},
): string {
  const block = styleToBlock(style);
  const head: string[] = [];
  const lines = source.split("\n");
  const opening = lines[preambleIndex(lines) - 1] ?? "";
  // Only built-in themes are PlantUML names; a custom theme id means nothing outside this app.
  const builtin = isPlantUmlTheme(themeId);
  if (builtin && !/^\s*!theme\b/m.test(source) && (block !== "" || STARTUML.test(opening))) {
    head.push(`!theme ${themeId}`);
  }
  if (block !== "") head.push(...block.split("\n"));
  return head.length === 0 ? source : insertPreamble(source, head);
}

/** Whether the id is a PlantUML `!theme` name; the Mermaid built-ins are not. */
function isPlantUmlTheme(id: string | null): boolean {
  return THEMES.some((t) => t.format === "plantuml" && t.id === id);
}

/** Pulls the `!theme` line of `withDiagramPreamble` out and returns it as the theme id. */
export function splitThemePreamble(source: string): { source: string; themeId: string | null } {
  const lines = source.split("\n");
  const at = preambleIndex(lines);
  // Elsewhere than after `@startuml`, the line is ours only when the style block follows it.
  const ours = STARTUML.test(lines[at - 1] ?? "") || lines[at + 1]?.trim() === STYLE_BLOCK_START;
  const themeId = ours ? THEME_LINE.exec(lines[at]?.trim() ?? "")?.[1] : undefined;
  // An unknown name stays in the source as the file's own `!theme` line.
  if (!themeId || !isPlantUmlTheme(themeId)) return { source, themeId: null };
  lines.splice(at, 1);
  return { source: lines.join("\n"), themeId };
}

/**
 * Pulls the marked style block of `withDiagramPreamble` out (run after `splitThemePreamble`). A
 * block holding anything a style cannot express stays in the source, so nothing is lost.
 */
export function splitStyleBlock(source: string): { source: string; style: Style } {
  const lines = source.split("\n");
  const at = preambleIndex(lines);
  const end = lines.findIndex((l, i) => i > at && l.trim() === STYLE_BLOCK_END);
  if (lines[at]?.trim() !== STYLE_BLOCK_START || end === -1) return { source, style: {} };
  const block = lines.slice(at, end + 1).map((l) => l.trim());
  const { style, kept } = parsePreamble(block.join("\n"));
  if (kept !== "" || Object.keys(style).length === 0) return { source, style: {} };
  lines.splice(at, end + 1 - at);
  return { source: lines.join("\n"), style };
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
        // The preamble is PlantUML syntax: other formats are written as they are.
        const text =
          d.format === "plantuml" ? withDiagramPreamble(d.source, d.themeId, d.style) : d.source;
        files[path] = strToU8(text);
      }
      return zipSync(files);
    },

    /**
     * Creates folders and diagrams from the paths in the zip, for this user. A diagram whose folder,
     * title and format already exist is skipped, so importing the same zip twice adds nothing.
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
        (await library.listDiagrams(userId)).map(
          (d) => `${d.folderId ?? ""}/${d.format}/${d.title}`,
        ),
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
        const dKey = `${parent ?? ""}/${p.format}/${p.title}`;
        if (existing.has(dKey)) {
          result.diagramsSkipped++;
          continue;
        }
        const text = strFromU8(p.bytes);
        const theme =
          p.format === "plantuml" ? splitThemePreamble(text) : { source: text, themeId: null };
        const { source, style } =
          p.format === "plantuml"
            ? splitStyleBlock(theme.source)
            : { source: theme.source, style: {} };
        await library.createDiagram(userId, {
          title: p.title,
          source,
          folderId: parent,
          format: p.format,
          themeId: theme.themeId,
          style,
        });
        existing.add(dKey);
        result.diagramsCreated++;
      }
      return result;
    },
  };
}

export type TransferService = ReturnType<typeof createTransferService>;
