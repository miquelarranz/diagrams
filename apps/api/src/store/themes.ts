import type { CreateThemeInput, DiagramFormat, Theme, UpdateThemeInput } from "@diagrams/shared";

/**
 * Persistence for themes. Every method takes the signed-in user's id and only sees that user's
 * rows. At most one theme per user and format is the default. Implementations must pass
 * `themeStoreContract`.
 */
export interface ThemeStore {
  list(userId: string): Promise<Theme[]>;
  get(userId: string, id: string): Promise<Theme | null>;
  /** The default theme for a format, or null when none is set. */
  getDefault(userId: string, format: DiagramFormat): Promise<Theme | null>;
  /** With `isDefault` it becomes the format's only default. */
  create(userId: string, input: CreateThemeInput): Promise<Theme>;
  /** Setting `isDefault: true` clears the flag on the user's other themes of that format. */
  update(userId: string, id: string, input: UpdateThemeInput): Promise<Theme | null>;
  delete(userId: string, id: string): Promise<boolean>;
}
