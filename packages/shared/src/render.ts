import { z } from "zod";
import { styleSchema } from "./style";
import { MAX_PREAMBLE_LENGTH } from "./themes";

export const renderOutputSchema = z.enum(["svg", "png"]);
export type RenderOutput = z.infer<typeof renderOutputSchema>;

/** `format` is the diagram language; PlantUML is the only one with a renderer for now. */
export const renderRequestSchema = z.object({
  source: z.string().min(1),
  themeId: z.string().min(1).optional(),
  /** The diagram's own style, written after the theme text; sent to preview unsaved changes. */
  style: styleSchema.optional(),
  /** Raw preamble to try out (the themes sample). Wins over `themeId`, the default theme and `style`. */
  preamble: z.string().max(MAX_PREAMBLE_LENGTH).optional(),
  format: z.string().min(1).default("plantuml"),
  output: renderOutputSchema.default("svg"),
});
export type RenderRequest = z.infer<typeof renderRequestSchema>;

export const renderErrorSchema = z.object({
  error: z.string(),
  line: z.number().int().positive().optional(),
});
export type RenderErrorBody = z.infer<typeof renderErrorSchema>;
