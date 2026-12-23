import { z } from "zod";
import { styleSchema } from "./style";

export const shareLinkSchema = z.object({
  /** Unguessable, URL-safe. Appears in `/s/:token`. */
  token: z.string().min(1),
  diagramId: z.uuid(),
  createdAt: z.string(),
});
export type ShareLink = z.infer<typeof shareLinkSchema>;

/**
 * What the public page may know about a shared diagram. A PlantUML one is drawn by the API, so only
 * its title; a Mermaid one is drawn by the page, which needs the source, theme text and style.
 */
export const sharedDiagramSchema = z.discriminatedUnion("format", [
  z.object({ format: z.literal("plantuml"), title: z.string() }),
  z.object({
    format: z.literal("mermaid"),
    title: z.string(),
    source: z.string(),
    /** The text of the theme that applies, "" when none does. */
    theme: z.string(),
    style: styleSchema,
  }),
]);
export type SharedDiagram = z.infer<typeof sharedDiagramSchema>;
