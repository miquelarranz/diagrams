import { z } from "zod";
import { diagramFormatSchema } from "./library";

export const MAX_PREAMBLE_LENGTH = 20_000;
export const MAX_THEME_NAME_LENGTH = 100;

/** A theme is plain text: the preamble placed in front of a diagram's source. Nothing else. */
export const themeSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** True for the built-in themes; they cannot be edited or deleted. */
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

const mermaidInit = (config: object) => `%%{init: ${JSON.stringify(config, null, 2)}}%%`;

/** The Mermaid built-ins, mirroring the PlantUML ones as closely as Mermaid allows. */
const mermaidPlain = {
  theme: "base",
  themeVariables: {
    background: "#FFFFFF",
    primaryColor: "#F1F1F1",
    primaryBorderColor: "#181818",
    primaryTextColor: "#000000",
    secondaryColor: "#FFFFFF",
    tertiaryColor: "#FFFFFF",
    lineColor: "#181818",
  },
};
const mermaidBlueprint = {
  theme: "base",
  themeVariables: {
    darkMode: true,
    background: "#003153",
    primaryColor: "#003153",
    primaryBorderColor: "#FFFFFF",
    primaryTextColor: "#FFFFFF",
    secondaryColor: "#0B4C7A",
    tertiaryColor: "#003153",
    lineColor: "#FFFFFF",
    textColor: "#FFFFFF",
    edgeLabelBackground: "#003153",
  },
};
const mermaidSketchy = {
  theme: "base",
  look: "handDrawn",
  handDrawnSeed: 1,
  themeVariables: {
    background: "#FFFFFF",
    primaryColor: "#FFFFFF",
    primaryBorderColor: "#181818",
    primaryTextColor: "#000000",
    secondaryColor: "#FFFFFF",
    tertiaryColor: "#FFFFFF",
    lineColor: "#181818",
  },
};

/**
 * Themes every user has; custom themes are added to these. The PlantUML ids are its built-in
 * `!theme` names; the Mermaid ones hold an `%%{init}%%` directive.
 */
export const THEMES: readonly Theme[] = [
  ...[
    { id: "plain", name: "Plain" },
    { id: "blueprint", name: "Blueprint" },
    { id: "sketchy-outline", name: "Sketchy outline" },
  ].map((t) => ({ ...t, preamble: `!theme ${t.id}` })),
  ...[
    { id: "mermaid-plain", name: "Plain", preamble: mermaidInit(mermaidPlain) },
    { id: "mermaid-blueprint", name: "Blueprint", preamble: mermaidInit(mermaidBlueprint) },
    {
      id: "mermaid-sketchy-outline",
      name: "Sketchy outline",
      preamble: mermaidInit(mermaidSketchy),
    },
  ].map((t) => ({ ...t, format: "mermaid" })),
].map((t) => themeSchema.parse({ ...t, builtin: true }));
