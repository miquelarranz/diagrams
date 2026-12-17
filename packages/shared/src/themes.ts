import { z } from "zod";

export const themeSchema = z.object({ id: z.string(), name: z.string() });
export type Theme = z.infer<typeof themeSchema>;

/** Themes a diagram can use (`themeId`). The ids are PlantUML built-in `!theme` names. */
export const THEMES: readonly Theme[] = [
  { id: "plain", name: "Plain" },
  { id: "blueprint", name: "Blueprint" },
  { id: "sketchy-outline", name: "Sketchy outline" },
];
