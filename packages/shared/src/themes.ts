import { z } from "zod";
import { diagramFormatSchema } from "./library";

export const MAX_PREAMBLE_LENGTH = 20_000;
export const MAX_THEME_NAME_LENGTH = 100;

/** A theme is plain text (a custom one; the built-ins below are `!theme` lines): the preamble placed in front of a diagram's source. Nothing else. */
export const themeSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** True for the PlantUML built-in themes (`!theme <id>`); they cannot be edited or deleted. */
  builtin: z.boolean().default(false),
  /** The diagram format it applies to; a theme can only be used on diagrams of this format. */
  format: diagramFormatSchema.default("plantuml"),
  preamble: z.string().default(""),
  isDefault: z.boolean().default(false),
  createdAt: z.string().default(""),
  updatedAt: z.string().default(""),
});
export type Theme = z.infer<typeof themeSchema>;

const name = z.string().trim().min(1).max(MAX_THEME_NAME_LENGTH);
const preamble = z.string().max(MAX_PREAMBLE_LENGTH);

export const createThemeSchema = z.object({
  name,
  format: diagramFormatSchema.default("plantuml"),
  preamble: preamble.default(""),
  isDefault: z.boolean().default(false),
});
export type CreateThemeInput = z.infer<typeof createThemeSchema>;

/** The format cannot change: diagrams may already use the theme. */
export const updateThemeSchema = z.object({
  name: name.optional(),
  preamble: preamble.optional(),
  isDefault: z.boolean().optional(),
});
export type UpdateThemeInput = z.infer<typeof updateThemeSchema>;

/** Themes every user has: the ids are PlantUML built-in `!theme` names. Custom themes are added to these. */
export const THEMES: readonly Theme[] = [
  { id: "plain", name: "Plain" },
  { id: "blueprint", name: "Blueprint" },
  { id: "sketchy-outline", name: "Sketchy outline" },
].map((t) => themeSchema.parse({ ...t, builtin: true, preamble: `!theme ${t.id}` }));
