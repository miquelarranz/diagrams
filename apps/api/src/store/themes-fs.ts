import { randomUUID } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { type Theme, themeSchema } from "@diagrams/shared";
import { createMutex, META_DIR, vaultFor, writeAtomic } from "./fs-vault";
import type { ThemeStore } from "./themes";

/**
 * Themes as one JSON file each in `<data folder>/.diagrams/themes/`, so they can be read, edited
 * and versioned by hand. A file that is not a valid theme is ignored. `ownerId` as in
 * `createFsLibraryStore`.
 */
export function createFsThemeStore(root: string, ownerId: string): ThemeStore {
  const base0 = path.resolve(root);
  const serial = createMutex();
  const dirFor = (userId: string) =>
    path.join(vaultFor(base0, ownerId, userId), META_DIR, "themes");
  const fileFor = (userId: string, id: string) => path.join(dirFor(userId), `${id}.json`);

  async function readAll(userId: string): Promise<Theme[]> {
    const names = await readdir(dirFor(userId)).catch(() => [] as string[]);
    const themes: Theme[] = [];
    for (const n of names) {
      if (!n.endsWith(".json")) continue;
      try {
        const t = themeSchema.safeParse(
          JSON.parse(await readFile(path.join(dirFor(userId), n), "utf8")),
        );
        if (t.success && `${t.data.id}.json` === n) themes.push(t.data);
      } catch {}
    }
    return themes.sort((a, b) => a.name.localeCompare(b.name));
  }
  const save = (userId: string, t: Theme) =>
    writeAtomic(fileFor(userId, t.id), `${JSON.stringify(t, null, 2)}\n`);

  async function clearOtherDefaults(userId: string, keep: Theme) {
    for (const o of await readAll(userId)) {
      if (o.id !== keep.id && o.format === keep.format && o.isDefault) {
        await save(userId, { ...o, isDefault: false });
      }
    }
  }

  return {
    list: (u) => serial(() => readAll(u)),
    get: (u, id) => serial(async () => (await readAll(u)).find((t) => t.id === id) ?? null),
    getDefault: (u, format) =>
      serial(
        async () => (await readAll(u)).find((t) => t.format === format && t.isDefault) ?? null,
      ),
    create: (u, input) =>
      serial(async () => {
        const at = new Date().toISOString();
        const t: Theme = {
          id: randomUUID(),
          builtin: false,
          ...input,
          createdAt: at,
          updatedAt: at,
        };
        await save(u, t);
        if (t.isDefault) await clearOtherDefaults(u, t);
        return t;
      }),
    update: (u, id, input) =>
      serial(async () => {
        const cur = (await readAll(u)).find((t) => t.id === id);
        if (!cur) return null;
        const t: Theme = {
          ...cur,
          ...(input.name !== undefined && { name: input.name }),
          ...(input.preamble !== undefined && { preamble: input.preamble }),
          ...(input.isDefault !== undefined && { isDefault: input.isDefault }),
          updatedAt: new Date().toISOString(),
        };
        await save(u, t);
        if (t.isDefault) await clearOtherDefaults(u, t);
        return t;
      }),
    delete: (u, id) =>
      serial(async () => {
        if (!(await readAll(u)).some((t) => t.id === id)) return false;
        await rm(fileFor(u, id));
        return true;
      }),
  };
}
