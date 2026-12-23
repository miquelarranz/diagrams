import type { ValidateSource } from "@diagrams/mcp";
import { checkMermaid } from "./mermaid-parser";
import { BROWSER_FORMATS, type RenderService } from "./render-service";
import { RenderError, type RenderErrorKind } from "./renderer";

/** Render failures that say the source (or its format) is wrong, as opposed to the renderer being down. */
const SOURCE_PROBLEMS: RenderErrorKind[] = [
  "invalid_source",
  "unsupported_format",
  "forbidden_include",
  "too_large",
];

/**
 * Checks Mermaid source with its parser and other source by rendering it. A problem with the source is returned as a message (with
 * the line when the renderer knows it). When the renderer is down or slow the source is let
 * through: a diagram that is saved can be fixed later, one that is lost cannot.
 */
export function createRenderValidator(service: RenderService): ValidateSource {
  return async (format, source) => {
    if (format === "mermaid") return checkMermaid(source);
    if (format in BROWSER_FORMATS) return null;
    try {
      await service.render({ source, format, output: "svg" });
      return null;
    } catch (err) {
      if (err instanceof RenderError && SOURCE_PROBLEMS.includes(err.kind)) {
        return err.line ? `${err.message} (line ${err.line})` : err.message;
      }
      return null;
    }
  };
}
