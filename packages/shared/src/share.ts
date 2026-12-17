import { z } from "zod";

export const shareLinkSchema = z.object({
  /** Unguessable, URL-safe. Appears in `/s/:token`. */
  token: z.string().min(1),
  diagramId: z.uuid(),
  createdAt: z.string(),
});
export type ShareLink = z.infer<typeof shareLinkSchema>;

/** What the public page may know about a shared diagram: nothing but its title. */
export const sharedDiagramSchema = z.object({ title: z.string() });
export type SharedDiagram = z.infer<typeof sharedDiagramSchema>;
