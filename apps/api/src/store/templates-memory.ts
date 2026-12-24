import { type Template, templateNameKey } from "@diagrams/shared";
import { DuplicateTemplateNameError, type TemplateStore } from "./templates";

/** In-memory store for tests. */
export function createMemoryTemplateStore(): TemplateStore {
  const rows = new Map<string, Template & { userId: string }>();
  const strip = ({ userId: _, ...t }: Template & { userId: string }): Template => t;
  const own = (u: string, id: string) => {
    const t = rows.get(id);
    return t && t.userId === u ? t : null;
  };
  const taken = (u: string, name: string, except?: string) =>
    [...rows.values()].some(
      (t) => t.userId === u && t.id !== except && templateNameKey(t.name) === templateNameKey(name),
    );
  const onlyDefault = (u: string, keep: Template) => {
    for (const t of rows.values()) {
      if (t.userId === u && t.id !== keep.id && t.format === keep.format) t.isDefault = false;
    }
  };
  return {
    async getDefault(u, format) {
      const t = [...rows.values()].find(
        (r) => r.userId === u && r.format === format && r.isDefault,
      );
      return t ? strip(t) : null;
    },
    async list(u) {
      return [...rows.values()]
        .filter((t) => t.userId === u)
        .map(strip)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async get(u, id) {
      const t = own(u, id);
      return t ? strip(t) : null;
    },
    async create(u, input) {
      if (taken(u, input.name)) throw new DuplicateTemplateNameError(input.name);
      const at = new Date().toISOString();
      const row = {
        id: crypto.randomUUID(),
        userId: u,
        builtin: false,
        ...input,
        name: input.name.trim(),
        createdAt: at,
        updatedAt: at,
      };
      rows.set(row.id, row);
      if (row.isDefault) onlyDefault(u, row);
      return strip(row);
    },
    async update(u, id, input) {
      const t = own(u, id);
      if (!t) return null;
      if (input.name !== undefined && taken(u, input.name, id)) {
        throw new DuplicateTemplateNameError(input.name);
      }
      if (input.name !== undefined) t.name = input.name.trim();
      if (input.title !== undefined) t.title = input.title;
      if (input.source !== undefined) t.source = input.source;
      if (input.isDefault !== undefined) t.isDefault = input.isDefault;
      if (input.isDefault) onlyDefault(u, t);
      t.updatedAt = new Date().toISOString();
      return strip(t);
    },
    async delete(u, id) {
      return own(u, id) ? rows.delete(id) : false;
    },
  };
}
