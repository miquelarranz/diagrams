import { randomUUID } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { type Template, templateNameKey, templateSchema } from "@diagrams/shared";
import { createMutex, META_DIR, vaultFor, writeAtomic } from "./fs-vault";
import { DuplicateTemplateNameError, type TemplateStore } from "./templates";

/**
 * Templates as one JSON file each in `<data folder>/.diagrams/templates/`. A file that is not a
 * valid template is skipped without hiding the others. `ownerId` as in `createFsLibraryStore`.
 */
export function createFsTemplateStore(root: string, ownerId: string): TemplateStore {
  const base0 = path.resolve(root);
  const serial = createMutex();
  const dirFor = (userId: string) =>
    path.join(vaultFor(base0, ownerId, userId), META_DIR, "templates");
  const fileFor = (userId: string, id: string) => path.join(dirFor(userId), `${id}.json`);

  async function readAll(userId: string): Promise<Template[]> {
    const names = await readdir(dirFor(userId)).catch(() => [] as string[]);
    const out: Template[] = [];
    for (const n of names) {
      if (!n.endsWith(".json")) continue;
      try {
        const t = templateSchema.safeParse(
          JSON.parse(await readFile(path.join(dirFor(userId), n), "utf8")),
        );
        if (t.success && `${t.data.id}.json` === n) out.push(t.data);
      } catch {}
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  const save = (userId: string, t: Template) =>
    writeAtomic(fileFor(userId, t.id), `${JSON.stringify(t, null, 2)}\n`);
  const clash = (all: Template[], name: string, except?: string) =>
    all.some((t) => t.id !== except && templateNameKey(t.name) === templateNameKey(name));

  return {
    list: (u) => serial(() => readAll(u)),
    get: (u, id) => serial(async () => (await readAll(u)).find((t) => t.id === id) ?? null),
    create: (u, input) =>
      serial(async () => {
        if (clash(await readAll(u), input.name)) throw new DuplicateTemplateNameError(input.name);
        const at = new Date().toISOString();
        const t: Template = {
          id: randomUUID(),
          builtin: false,
          ...input,
          name: input.name.trim(),
          createdAt: at,
          updatedAt: at,
        };
        await save(u, t);
        return t;
      }),
    update: (u, id, input) =>
      serial(async () => {
        const all = await readAll(u);
        const cur = all.find((t) => t.id === id);
        if (!cur) return null;
        if (input.name !== undefined && clash(all, input.name, id)) {
          throw new DuplicateTemplateNameError(input.name);
        }
        const t: Template = {
          ...cur,
          ...(input.name !== undefined && { name: input.name.trim() }),
          ...(input.format !== undefined && { format: input.format }),
          ...(input.title !== undefined && { title: input.title }),
          ...(input.source !== undefined && { source: input.source }),
          updatedAt: new Date().toISOString(),
        };
        await save(u, t);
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
