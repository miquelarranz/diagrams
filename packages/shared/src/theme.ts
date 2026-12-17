import { z } from "zod";
import { diagramFormatSchema } from "./library";

export const MAX_PREAMBLE_LENGTH = 20_000;

/** A theme is plain text: the preamble placed in front of a diagram's source. Nothing else. */
export const themeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The diagram format it applies to; a theme can only be used on diagrams of this format. */
  format: diagramFormatSchema,
  preamble: z.string(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Theme = z.infer<typeof themeSchema>;

const name = z.string().trim().min(1).max(100);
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
