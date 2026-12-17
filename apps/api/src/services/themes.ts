import type { CreateThemeInput, DiagramFormat, Theme, UpdateThemeInput } from "@diagrams/shared";
import { THEMES } from "@diagrams/shared";
import type { LibraryStore } from "../store/library";
import type { ThemeStore } from "../store/themes";

export type ThemeErrorKind = "not_found" | "in_use";

export class ThemeError extends Error {
  constructor(
    readonly kind: ThemeErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/** Rules for themes. No HTTP, no SQL. Every call is for one user. */
export function createThemeService(deps: { themes: ThemeStore; library: LibraryStore }) {
  const { themes, library } = deps;

  return {
    /** The built-in themes, then the user's own. */
    async list(userId: string): Promise<Theme[]> {
      return [...THEMES, ...(await themes.list(userId))];
    },

    async get(userId: string, id: string): Promise<Theme> {
      const t = await themes.get(userId, id);
      if (!t) throw new ThemeError("not_found", "theme not found");
      return t;
    },

    create: (userId: string, input: CreateThemeInput): Promise<Theme> =>
      themes.create(userId, input),

    async update(userId: string, id: string, input: UpdateThemeInput): Promise<Theme> {
      const t = await themes.update(userId, id, input);
      if (!t) throw new ThemeError("not_found", "theme not found");
      return t;
    },

    /** Refused while a diagram uses the theme: it would silently change that diagram's look. */
    async delete(userId: string, id: string): Promise<void> {
      if (!(await themes.get(userId, id))) throw new ThemeError("not_found", "theme not found");
      const used = await library.countDiagramsUsingTheme(userId, id);
      if (used > 0) {
        throw new ThemeError(
          "in_use",
          `theme is used by ${used} diagram${used === 1 ? "" : "s"}; change or clear it there first`,
        );
      }
      await themes.delete(userId, id);
    },

    /**
     * The preamble that styles a diagram: its own theme if it has one, else the user's default for
     * its format, else none. Null when `themeId` names a theme that is missing, foreign or of
     * another format.
     */
    async preambleFor(
      userId: string,
      format: DiagramFormat,
      themeId: string | null | undefined,
    ): Promise<string | null> {
      if (themeId) {
        const builtin = THEMES.find((t) => t.id === themeId);
        if (builtin) return format === builtin.format ? builtin.preamble : null;
        const t = await themes.get(userId, themeId);
        return t && t.format === format ? t.preamble : null;
      }
      return (await themes.getDefault(userId, format))?.preamble ?? "";
    },
  };
}
export type ThemeService = ReturnType<typeof createThemeService>;
