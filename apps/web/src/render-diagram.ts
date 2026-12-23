import type { DiagramFormat, Style } from "@diagrams/shared";
import { renderSvg } from "./api";

export interface RenderLook {
  themeId?: string | null;
  style?: Style;
  /** Raw theme text to try out. */
  preamble?: string;
}

/**
 * Draws a source as SVG, by whoever draws its format: the API for PlantUML, this browser for
 * Mermaid. Rejects with the renderer's message on invalid source or theme. Of `look`, Mermaid
 * takes only `preamble`, the theme's text (the API resolves `themeId` for PlantUML; for Mermaid
 * the caller does). Styles are not applied to Mermaid yet.
 */
export async function renderDiagram(
  format: DiagramFormat,
  source: string,
  signal?: AbortSignal,
  look?: RenderLook,
): Promise<Blob> {
  if (format === "plantuml") return renderSvg(source, signal, look);
  // Only the wrapper: it loads the mermaid library itself, when first asked to draw.
  const { renderMermaid } = await import("./mermaid-renderer");
  return new Blob([await renderMermaid(source, signal, look?.preamble ?? "")], {
    type: "image/svg+xml",
  });
}
