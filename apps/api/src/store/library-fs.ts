import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_DIAGRAM_FORMAT,
  type Diagram,
  type DiagramFormat,
  type DiagramSummary,
  FORMAT_EXTENSIONS,
  type Folder,
  formatForFileName,
  type Revision,
  type RevisionSummary,
  type Style,
} from "@diagrams/shared";
import { assertSafeName, createMutex, insideOf, META_DIR, vaultFor, writeAtomic } from "./fs-vault";
import { InvalidNameError, type LibraryStore, MAX_REVISIONS } from "./library";

const EXTENSIONS = Object.values(FORMAT_EXTENSIONS).map((e) => `.${e}`);

type FolderEntry = { path: string; createdAt: string; updatedAt: string };
type DiagramEntry = {
  path: string;
  version: number;
  themeId: string | null;
  /** Absent in indexes written before diagrams had a style. */
  style?: Style;
  createdAt: string;
  updatedAt: string;
  /** mtime of the file as we last wrote or saw it; a different one means it was edited outside. */
  mtimeMs: number;
};
/** Ids and per-diagram metadata the files themselves cannot carry. Lives in `.diagrams/index.json`. */
type Index = { folders: Record<string, FolderEntry>; diagrams: Record<string, DiagramEntry> };
type RevisionFile = Revision;

const now = () => new Date().toISOString();
const dirOf = (rel: string) => (rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
const baseOf = (rel: string) => rel.slice(rel.lastIndexOf("/") + 1);
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
const extOf = (rel: string) => rel.slice(rel.lastIndexOf("."));
const titleOf = (rel: string) => baseOf(rel).slice(0, -extOf(rel).length);
const formatOf = (rel: string): DiagramFormat => formatForFileName(rel) ?? DEFAULT_DIAGRAM_FORMAT;

/**
 * Library on a local folder: folders are directories, a diagram is `<folder>/<title>.puml` (`.mmd` for Mermaid). Ids,
 * versions, theme ids and styles are kept in `.diagrams/index.json`, history in `.diagrams/history/`.
 * Files added or edited outside the app are picked up on the next call (an outside edit counts as
 * a new version). Hidden entries and symlinks are ignored; every path stays inside the data folder.
 * `ownerId` is the user whose data is the folder itself (the local user); other ids get a private
 * area under `.diagrams/users/`.
 */
export function createFsLibraryStore(root: string, ownerId: string): LibraryStore {
  const base0 = path.resolve(root);
  const serial = createMutex();

  type Ctx = { base: string; index: Index };

  const abs = (c: Ctx, rel: string) => insideOf(c.base, rel);
  const metaDir = (c: Ctx) => abs(c, META_DIR);
  const historyDir = (c: Ctx, id: string) => path.join(metaDir(c), "history", id);

  async function exists(p: string) {
    return stat(p).then(
      () => true,
      () => false,
    );
  }

  /** A name free in `dir`: `name`, then `name (2)`, `name (3)`... */
  async function freeName(c: Ctx, dir: string, stem: string, ext: string, own?: string) {
    for (let n = 1; ; n++) {
      const rel = join(dir, `${n === 1 ? stem : `${stem} (${n})`}${ext}`);
      if (rel === own || !(await exists(abs(c, rel)))) return rel;
    }
  }

  async function walk(c: Ctx, dir: string, dirs: string[], files: string[]) {
    const entries = await readdir(abs(c, dir || "."), { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      const rel = join(dir, e.name);
      if (e.isDirectory()) {
        dirs.push(rel);
        await walk(c, rel, dirs, files);
      } else if (
        e.isFile() &&
        EXTENSIONS.some((x) => e.name.endsWith(x) && e.name.length > x.length)
      ) {
        files.push(rel);
      }
    }
  }

  async function writeRevision(c: Ctx, id: string, rev: RevisionFile) {
    const dir = historyDir(c, id);
    await writeAtomic(path.join(dir, `${rev.version}.json`), JSON.stringify(rev));
    const versions = await revisionVersions(c, id);
    for (const v of versions.slice(MAX_REVISIONS)) await rm(path.join(dir, `${v}.json`));
  }

  /** Newest first. */
  async function revisionVersions(c: Ctx, id: string): Promise<number[]> {
    const names = await readdir(historyDir(c, id)).catch(() => [] as string[]);
    return names
      .filter((n) => /^\d+\.json$/.test(n))
      .map((n) => Number.parseInt(n, 10))
      .sort((x, y) => y - x);
  }

  /** Brings the index in line with what is on disk. */
  async function sync(c: Ctx) {
    const dirs: string[] = [];
    const files: string[] = [];
    await walk(c, "", dirs, files);

    const known = new Map(Object.entries(c.index.folders).map(([id, f]) => [f.path, id]));
    for (const [id, f] of Object.entries(c.index.folders)) {
      if (!dirs.includes(f.path)) delete c.index.folders[id];
    }
    for (const d of dirs) {
      if (known.has(d)) continue;
      const t = now();
      c.index.folders[randomUUID()] = { path: d, createdAt: t, updatedAt: t };
    }

    const byPath = new Map(Object.entries(c.index.diagrams).map(([id, e]) => [e.path, id]));
    for (const [id, e] of Object.entries(c.index.diagrams)) {
      if (!files.includes(e.path)) {
        delete c.index.diagrams[id];
        await rm(historyDir(c, id), { recursive: true, force: true });
      }
    }
    for (const rel of files) {
      const st = await stat(abs(c, rel));
      const id = byPath.get(rel);
      const entry = id ? c.index.diagrams[id] : undefined;
      if (id && entry) {
        if (entry.mtimeMs === st.mtimeMs) continue;
        entry.version += 1;
        entry.mtimeMs = st.mtimeMs;
        entry.updatedAt = st.mtime.toISOString();
        await writeRevision(c, id, {
          version: entry.version,
          title: titleOf(rel),
          source: await readFile(abs(c, rel), "utf8"),
          themeId: entry.themeId,
          style: entry.style ?? {},
          createdAt: now(),
        });
      } else {
        const newId = randomUUID();
        const e: DiagramEntry = {
          path: rel,
          version: 1,
          themeId: null,
          style: {},
          createdAt: st.birthtime.toISOString(),
          updatedAt: st.mtime.toISOString(),
          mtimeMs: st.mtimeMs,
        };
        c.index.diagrams[newId] = e;
        await writeRevision(c, newId, {
          version: 1,
          title: titleOf(rel),
          source: await readFile(abs(c, rel), "utf8"),
          themeId: null,
          style: {},
          createdAt: now(),
        });
      }
    }
  }

  async function load(c: { base: string }): Promise<Index> {
    try {
      const raw = JSON.parse(await readFile(path.join(c.base, META_DIR, "index.json"), "utf8"));
      return { folders: raw.folders ?? {}, diagrams: raw.diagrams ?? {} };
    } catch {
      return { folders: {}, diagrams: {} };
    }
  }

  /** One call at a time: load, sync with the disk, run, save the index if it changed. */
  function withVault<T>(userId: string, fn: (c: Ctx) => Promise<T>): Promise<T> {
    return serial(async () => {
      const base = vaultFor(base0, ownerId, userId);
      await mkdir(base, { recursive: true });
      const c: Ctx = { base, index: await load({ base }) };
      const before = JSON.stringify(c.index);
      await sync(c);
      try {
        return await fn(c);
      } finally {
        if (JSON.stringify(c.index) !== before) {
          await writeAtomic(path.join(metaDir(c), "index.json"), JSON.stringify(c.index, null, 2));
        }
      }
    });
  }

  const folderIdAt = (c: Ctx, rel: string): string | null => {
    if (rel === "") return null;
    return Object.entries(c.index.folders).find(([, f]) => f.path === rel)?.[0] ?? null;
  };
  const folderDir = (c: Ctx, id: string | null): string => {
    if (id === null) return "";
    const f = c.index.folders[id];
    if (!f) throw new InvalidNameError("folder not found");
    return f.path;
  };

  const toFolder = (c: Ctx, id: string, f: FolderEntry): Folder => ({
    id,
    parentId: folderIdAt(c, dirOf(f.path)),
    name: baseOf(f.path),
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  });
  const toSummary = (c: Ctx, id: string, e: DiagramEntry): DiagramSummary => ({
    id,
    folderId: folderIdAt(c, dirOf(e.path)),
    title: titleOf(e.path),
    format: formatOf(e.path),
    version: e.version,
    themeId: e.themeId,
    style: e.style ?? {},
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  });
  const toDiagram = async (c: Ctx, id: string, e: DiagramEntry): Promise<Diagram> => ({
    ...toSummary(c, id, e),
    source: await readFile(abs(c, e.path), "utf8"),
  });

  /** Writes the source and records its mtime so it is not mistaken for an outside edit. */
  async function writeSource(c: Ctx, e: DiagramEntry, source: string) {
    await writeFile(abs(c, e.path), source);
    const st = await stat(abs(c, e.path));
    e.mtimeMs = st.mtimeMs;
    e.updatedAt = st.mtime.toISOString();
  }

  /** Renames a directory and fixes the paths of everything inside it. */
  function repath(c: Ctx, from: string, to: string) {
    const fix = (p: string) =>
      p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p;
    for (const f of Object.values(c.index.folders)) f.path = fix(f.path);
    for (const d of Object.values(c.index.diagrams)) d.path = fix(d.path);
  }

  async function relocateFolder(c: Ctx, id: string, parentDir: string, name: string) {
    const f = c.index.folders[id];
    if (!f) return null;
    const target = await freeName(c, parentDir, name, "", f.path);
    if (target !== f.path) {
      await rename(abs(c, f.path), abs(c, target));
      repath(c, f.path, target);
    }
    f.updatedAt = now();
    return toFolder(c, id, f);
  }

  return {
    listFolders: (u) =>
      withVault(u, async (c) =>
        Object.entries(c.index.folders).map(([id, f]) => toFolder(c, id, f)),
      ),
    getFolder: (u, id) =>
      withVault(u, async (c) => {
        const f = c.index.folders[id];
        return f ? toFolder(c, id, f) : null;
      }),
    createFolder: (u, input) =>
      withVault(u, async (c) => {
        const name = assertSafeName(input.name);
        const rel = await freeName(c, folderDir(c, input.parentId), name, "");
        await mkdir(abs(c, rel));
        const id = randomUUID();
        const t = now();
        const f = { path: rel, createdAt: t, updatedAt: t };
        c.index.folders[id] = f;
        return toFolder(c, id, f);
      }),
    renameFolder: (u, id, name) =>
      withVault(u, async (c) => {
        const f = c.index.folders[id];
        if (!f) return null;
        return relocateFolder(c, id, dirOf(f.path), assertSafeName(name));
      }),
    setFolderParent: (u, id, parentId) =>
      withVault(u, async (c) => {
        const f = c.index.folders[id];
        if (!f) return null;
        return relocateFolder(c, id, folderDir(c, parentId), baseOf(f.path));
      }),
    folderHasContent: (u, id) =>
      withVault(u, async (c) => {
        const f = c.index.folders[id];
        if (!f) return false;
        const inside = (p: string) => p.startsWith(`${f.path}/`);
        return (
          Object.values(c.index.folders).some((o) => inside(o.path)) ||
          Object.values(c.index.diagrams).some((d) => inside(d.path))
        );
      }),
    deleteFolder: (u, id) =>
      withVault(u, async (c) => {
        const f = c.index.folders[id];
        if (!f) return false;
        await rm(abs(c, f.path), { recursive: true, force: true });
        const inside = (p: string) => p === f.path || p.startsWith(`${f.path}/`);
        for (const [fid, o] of Object.entries(c.index.folders)) {
          if (inside(o.path)) delete c.index.folders[fid];
        }
        for (const [did, d] of Object.entries(c.index.diagrams)) {
          if (!inside(d.path)) continue;
          delete c.index.diagrams[did];
          await rm(historyDir(c, did), { recursive: true, force: true });
        }
        return true;
      }),

    listDiagrams: (u, filter) =>
      withVault(u, async (c) =>
        Object.entries(c.index.diagrams)
          .map(([id, e]) => toSummary(c, id, e))
          .filter((d) => filter?.folderId === undefined || d.folderId === filter.folderId)
          .sort((x, y) => x.title.localeCompare(y.title)),
      ),
    searchDiagrams: (u, query, limit) =>
      withVault(u, async (c) => {
        const q = query.toLowerCase();
        const hits: DiagramSummary[] = [];
        for (const [id, e] of Object.entries(c.index.diagrams)) {
          const title = titleOf(e.path);
          const matches =
            title.toLowerCase().includes(q) ||
            (await readFile(abs(c, e.path), "utf8")).toLowerCase().includes(q);
          if (matches) hits.push(toSummary(c, id, e));
        }
        return hits.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)).slice(0, limit);
      }),
    getDiagram: (u, id) =>
      withVault(u, async (c) => {
        const e = c.index.diagrams[id];
        return e ? toDiagram(c, id, e) : null;
      }),
    createDiagram: (u, input) =>
      withVault(u, async (c) => {
        const title = assertSafeName(input.title);
        const ext = `.${FORMAT_EXTENSIONS[input.format]}`;
        const rel = await freeName(c, folderDir(c, input.folderId), title, ext);
        const t = now();
        const e: DiagramEntry = {
          path: rel,
          version: 1,
          themeId: input.themeId,
          style: input.style ?? {},
          createdAt: t,
          updatedAt: t,
          mtimeMs: 0,
        };
        await writeSource(c, e, input.source);
        const id = randomUUID();
        c.index.diagrams[id] = e;
        await writeRevision(c, id, {
          version: 1,
          title: titleOf(rel),
          source: input.source,
          themeId: e.themeId,
          style: e.style,
          createdAt: t,
        });
        return toDiagram(c, id, e);
      }),
    updateDiagram: (u, id, input) =>
      withVault(u, async (c) => {
        const e = c.index.diagrams[id];
        if (!e) return { status: "not_found" as const };
        if (e.version !== input.expectedVersion) {
          return { status: "conflict" as const, currentVersion: e.version };
        }
        const title = input.title === undefined ? undefined : assertSafeName(input.title);
        if (title !== undefined && title !== titleOf(e.path)) {
          const target = await freeName(c, dirOf(e.path), title, extOf(e.path), e.path);
          await rename(abs(c, e.path), abs(c, target));
          e.path = target;
        }
        const source = input.source ?? (await readFile(abs(c, e.path), "utf8"));
        if (input.themeId !== undefined) e.themeId = input.themeId;
        if (input.style !== undefined) e.style = input.style;
        e.version += 1;
        await writeSource(c, e, source);
        await writeRevision(c, id, {
          version: e.version,
          title: titleOf(e.path),
          source,
          themeId: e.themeId,
          style: e.style ?? {},
          createdAt: now(),
        });
        return { status: "ok" as const, diagram: await toDiagram(c, id, e) };
      }),
    moveDiagram: (u, id, folderId) =>
      withVault(u, async (c) => {
        const e = c.index.diagrams[id];
        if (!e) return null;
        const dir = folderDir(c, folderId);
        const target = await freeName(c, dir, titleOf(e.path), extOf(e.path), e.path);
        if (target !== e.path) {
          await rename(abs(c, e.path), abs(c, target));
          e.path = target;
        }
        return toDiagram(c, id, e);
      }),
    deleteDiagram: (u, id) =>
      withVault(u, async (c) => {
        const e = c.index.diagrams[id];
        if (!e) return false;
        await rm(abs(c, e.path), { force: true });
        delete c.index.diagrams[id];
        await rm(historyDir(c, id), { recursive: true, force: true });
        return true;
      }),
    countDiagramsUsingTheme: (u, themeId) =>
      withVault(
        u,
        async (c) => Object.values(c.index.diagrams).filter((d) => d.themeId === themeId).length,
      ),

    listRevisions: (u, diagramId) =>
      withVault(u, async (c) => {
        if (!c.index.diagrams[diagramId]) return null;
        const out: RevisionSummary[] = [];
        for (const v of await revisionVersions(c, diagramId)) {
          const r = await readRevision(c, diagramId, v);
          if (r) out.push({ version: r.version, title: r.title, createdAt: r.createdAt });
        }
        return out;
      }),
    getRevision: (u, diagramId, version) =>
      withVault(u, async (c) => {
        if (!c.index.diagrams[diagramId]) return null;
        return readRevision(c, diagramId, version);
      }),
  };

  async function readRevision(c: Ctx, id: string, version: number): Promise<Revision | null> {
    try {
      const file = path.join(historyDir(c, id), `${version}.json`);
      const rev: Revision = JSON.parse(await readFile(file, "utf8"));
      return { ...rev, style: rev.style ?? {} };
    } catch {
      return null;
    }
  }
}
