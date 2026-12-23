/** How each diagram format writes a visual style into theme text, and reads it back. */
import {
  buildMermaidPreamble,
  buildPreamble,
  type DiagramFormat,
  mermaidThemeStyle,
  parseMermaidPreamble,
  parsePreamble,
  type Style,
} from "@diagrams/shared";

export const buildStylePreamble = (format: DiagramFormat, style: Style, kept: string) =>
  format === "mermaid" ? buildMermaidPreamble(style, kept) : buildPreamble(style, kept);

/** The style the pickers edit, and the text they leave alone. */
export const parseStylePreamble = (format: DiagramFormat, preamble: string) =>
  format === "mermaid" ? parseMermaidPreamble(preamble) : parsePreamble(preamble);

/** What a theme sets, shown under a diagram's own style. */
export const themeStyleOf = (format: DiagramFormat, preamble: string): Style =>
  format === "mermaid" ? mermaidThemeStyle(preamble) : parsePreamble(preamble).style;
