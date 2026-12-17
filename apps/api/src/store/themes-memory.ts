import type { Theme } from "@diagrams/shared";
import type { ThemeStore } from "./themes";

/** In-memory store for tests. */
export function createMemoryThemeStore(): ThemeStore {
  const rows = new Map<string, Theme & { userId: string }>();
  const strip = ({ userId: _, ...t }: Theme & { userId: string }): Theme => t;
  const own = (u: string, id: string) => {
    const t = rows.get(id);
    return t && t.userId === u ? t : null;
  };
  const clearDefault = (u: string, format: Theme["format"], except: string) => {
    for (const t of rows.values()) {
      if (t.userId === u && t.format === format && t.id !== except) t.isDefault = false;
    }
  };
  return {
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
    async getDefault(u, format) {
      const t = [...rows.values()].find(
        (r) => r.userId === u && r.format === format && r.isDefault,
      );
      return t ? strip(t) : null;
    },
    async create(u, input) {
      const at = new Date().toISOString();
      const row = {
        id: crypto.randomUUID(),
        userId: u,
        builtin: false,
        ...input,
        createdAt: at,
        updatedAt: at,
      };
      rows.set(row.id, row);
      if (row.isDefault) clearDefault(u, row.format, row.id);
      return strip(row);
    },
    async update(u, id, input) {
      const t = own(u, id);
      if (!t) return null;
      if (input.name !== undefined) t.name = input.name;
      if (input.preamble !== undefined) t.preamble = input.preamble;
      if (input.isDefault !== undefined) t.isDefault = input.isDefault;
      if (t.isDefault) clearDefault(u, t.format, t.id);
      t.updatedAt = new Date().toISOString();
      return strip(t);
    },
    async delete(u, id) {
      return own(u, id) ? rows.delete(id) : false;
    },
  };
}
