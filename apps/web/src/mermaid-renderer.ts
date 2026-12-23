import { MAX_MERMAID_EDGES, MAX_MERMAID_SOURCE } from "@diagrams/shared";
import type { Mermaid, MermaidConfig } from "mermaid";
import { assertDrawable } from "./mermaid-limits";
import { sanitizeSvg } from "./sanitize-svg";

/** Mermaid's own defaults, checked here so that going over ends in an error, not in a picture. */
export const MAX_TEXT_SIZE = MAX_MERMAID_SOURCE;
export const MAX_EDGES = MAX_MERMAID_EDGES;
export const RENDER_TIMEOUT_MS = 10_000;

const CONFIG: MermaidConfig = {
  startOnLoad: false,
  securityLevel: "strict",
  // Labels as SVG text: HTML labels would not survive sanitising or the PNG export.
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  maxTextSize: MAX_TEXT_SIZE,
  maxEdges: MAX_EDGES,
  suppressErrorRendering: true,
  // What a directive or front matter in the source may not change.
  secure: [
    "secure",
    "securityLevel",
    "startOnLoad",
    "maxTextSize",
    "maxEdges",
    "suppressErrorRendering",
    "htmlLabels",
    "dompurifyConfig",
  ],
};

let loading: Promise<Mermaid> | null = null;
/** The library is a chunk of its own, fetched when the first Mermaid diagram is drawn. */
function load(): Promise<Mermaid> {
  loading ??= import("mermaid").then(
    ({ default: mermaid }) => {
      mermaid.initialize(CONFIG);
      return mermaid;
    },
    (err) => {
      loading = null; // try again next time
      throw err;
    },
  );
  return loading;
}

/** Adds the line to a parser message that does not carry it. */
function parseError(err: unknown): Error {
  // A picture shape whose image did not load (the content security policy blocks other sites).
  if ((err as { name?: string } | null)?.name === "EncodingError") {
    return new Error("A picture in the diagram could not be loaded (other sites are blocked)");
  }
  const message = err instanceof Error ? err.message : String(err);
  const line = (err as { hash?: { loc?: { first_line?: number } } } | null)?.hash?.loc?.first_line;
  return new Error(line && !/\bline \d/i.test(message) ? `Line ${line}: ${message}` : message);
}

/** Sanitised, with the drawing's size in pixels (Mermaid gives "as wide as the parent"). */
function finish(raw: string): string {
  const host = document.createElement("div");
  host.append(sanitizeSvg(raw, { keepStyle: true }));
  const svg = host.querySelector("svg");
  if (!svg) throw new Error("Mermaid drew nothing");
  const [, , width, height] = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/);
  if (Number(width) > 0 && Number(height) > 0) {
    svg.setAttribute("width", String(Number(width)));
    svg.setAttribute("height", String(Number(height)));
    svg.style.removeProperty("max-width");
  }
  return new XMLSerializer().serializeToString(svg);
}

let drawings = 0;

/** Mermaid's name for the diagram's type; undefined when it knows none (drawing will say so). */
function typeOf(mermaid: Mermaid, source: string): string | undefined {
  try {
    return mermaid.detectType(source);
  } catch {
    return undefined;
  }
}

async function draw(mermaid: Mermaid, source: string): Promise<string> {
  drawings += 1;
  const id = `mermaid-diagram-${drawings}`;
  // Mermaid measures text while drawing: it needs a place that is laid out but not seen.
  const stage = document.createElement("div");
  stage.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden";
  stage.setAttribute("aria-hidden", "true");
  document.body.append(stage);
  try {
    return finish((await mermaid.render(id, source, stage)).svg);
  } catch (err) {
    throw parseError(err);
  } finally {
    stage.remove();
  }
}

/**
 * Draws Mermaid source in the browser. The timeout only ends a drawing that is waiting: it cannot
 * interrupt layout, which is synchronous. `assertDrawable` refuses what would take long.
 */
export async function renderMermaid(source: string, signal?: AbortSignal): Promise<string> {
  if (source.length > MAX_TEXT_SIZE) {
    throw new Error(`Diagram too large: more than ${MAX_TEXT_SIZE} characters`);
  }
  const mermaid = await load();
  signal?.throwIfAborted();
  assertDrawable(typeOf(mermaid, source), source);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Drawing took longer than ${RENDER_TIMEOUT_MS / 1000} seconds`)),
      RENDER_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([draw(mermaid, source), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
