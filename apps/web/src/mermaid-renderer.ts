import { MAX_MERMAID_EDGES, MAX_MERMAID_SOURCE } from "@diagrams/shared";
import type { Mermaid, MermaidConfig } from "mermaid";
import { assertDrawable } from "./mermaid-limits";
import { composeMermaidConfig, parseMermaidTheme } from "./mermaid-theme";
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

/**
 * The background as a shape under everything else: the CSS one on the root is ignored by most
 * apps that open a downloaded SVG.
 */
function paintBackground(svg: SVGElement): void {
  const [x, y, width, height] = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/);
  if (!(Number(width) > 0 && Number(height) > 0)) return;
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [name, value] of Object.entries({ x, y, width, height })) {
    rect.setAttribute(name, value ?? "0");
  }
  // Inline, so that a theme's rules for `rect` do not repaint it.
  rect.style.fill = svg.style.backgroundColor;
  rect.style.stroke = "none";
  // In the preview, a click on empty space is not a click on a shape.
  rect.style.pointerEvents = "none";
  svg.prepend(rect);
}

/**
 * Sanitised, with the drawing's size in pixels (Mermaid gives "as wide as the parent") and the
 * theme's background, which Mermaid only uses to derive colours and never paints.
 */
function finish(raw: string, background: string | undefined, links: Links): string {
  const host = document.createElement("div");
  host.append(sanitizeSvg(raw, { keepStyle: true }));
  const svg = host.querySelector("svg");
  if (!svg) throw new Error("Mermaid drew nothing");
  // The property takes a colour and nothing else.
  if (background) svg.style.backgroundColor = background;
  if (svg.style.backgroundColor) paintBackground(svg);
  // Edge paths and their labels carry Mermaid's edge id.
  for (const el of svg.querySelectorAll("path[data-edge][data-id], g.label[data-id]")) {
    const link = links.get(el.getAttribute("data-id") as string);
    if (!link) continue;
    el.setAttribute("data-link-index", String(link.index));
    el.setAttribute("data-link-label", link.label);
  }
  // Mermaid writes each word in a `tspan` with a leading space, which librsvg drops without this.
  // Only such text: elsewhere a stray trailing space would start to count and move things.
  for (const text of svg.querySelectorAll("text")) {
    if (![...text.querySelectorAll("tspan")].some((t) => t.textContent?.startsWith(" "))) continue;
    text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
  }
  const [, , width, height] = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/);
  if (Number(width) > 0 && Number(height) > 0) {
    svg.setAttribute("width", String(Number(width)));
    svg.setAttribute("height", String(Number(height)));
    svg.style.removeProperty("max-width");
  }
  return new XMLSerializer().serializeToString(svg);
}

/**
 * Sets the configuration this drawing is made with: the strict settings, over what the source says
 * of itself, over the theme. Mermaid applies the source's own settings again while drawing; merging
 * them here as well is what makes colours derived from them follow the source, not the theme.
 */
async function configure(
  mermaid: Mermaid,
  source: string,
  theme: MermaidConfig,
): Promise<string | undefined> {
  mermaid.initialize(structuredClone(CONFIG));
  if (Object.keys(theme).length === 0) return;
  let own: MermaidConfig;
  try {
    const parsed = await mermaid.parse(source);
    own = parsed.config ?? {};
  } catch (err) {
    throw parseError(err);
  }
  const config = composeMermaidConfig(theme, own);
  const strict = structuredClone(CONFIG);
  // While drawing, Mermaid puts the source's `themeCSS` in place of ours, not after it. Locked,
  // the source cannot: what was composed above (the theme's, then the source's) stays.
  if (theme.themeCSS && own.themeCSS) strict.secure?.push("themeCSS");
  mermaid.initialize({
    ...config,
    ...strict,
    flowchart: { ...config.flowchart, ...CONFIG.flowchart },
  });
  return config.themeVariables?.background;
}

/** Mermaid's configuration is global: one drawing at a time, so none takes another's theme. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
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

type Links = Map<string, { index: number; label: string }>;

/**
 * A flowchart's edges by the id they are drawn with: their place in the source, which is how
 * `linkStyle` names them, and the nodes they join. Empty for other diagrams.
 */
async function linksOf(mermaid: Mermaid, source: string): Promise<Links> {
  if (!typeOf(mermaid, source)?.startsWith("flowchart")) return new Map();
  try {
    const { db } = await mermaid.mermaidAPI.getDiagramFromText(source);
    const flow = db as unknown as {
      getEdges(): { id: string; start: string; end: string }[];
      getVertices(): Map<string, { text?: string }>;
    };
    const vertices = flow.getVertices();
    const nameOf = (id: string) => vertices.get(id)?.text?.replace(/\s+/g, " ") || id;
    return new Map(
      flow
        .getEdges()
        .map((e, index) => [e.id, { index, label: `${nameOf(e.start)} → ${nameOf(e.end)}` }]),
    );
  } catch {
    return new Map(); // drawn all the same, only its edges cannot be clicked
  }
}

async function draw(mermaid: Mermaid, source: string, background?: string): Promise<string> {
  drawings += 1;
  const id = `mermaid-diagram-${drawings}`;
  // Mermaid measures text while drawing: it needs a place that is laid out but not seen.
  const stage = document.createElement("div");
  stage.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden";
  stage.setAttribute("aria-hidden", "true");
  document.body.append(stage);
  try {
    const { svg } = await mermaid.render(id, source, stage);
    return finish(svg, background, await linksOf(mermaid, source));
  } catch (err) {
    throw parseError(err);
  } finally {
    stage.remove();
  }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Drawing took longer than ${RENDER_TIMEOUT_MS / 1000} seconds`)),
      RENDER_TIMEOUT_MS,
    );
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Draws Mermaid source in the browser, styled by the theme text `preamble` (the source's own
 * directives and front matter beat it). The timeout only ends a drawing that is waiting: it cannot
 * interrupt layout, which is synchronous. `assertDrawable` refuses what would take long.
 */
export async function renderMermaid(
  source: string,
  signal?: AbortSignal,
  preamble = "",
): Promise<string> {
  if (source.length > MAX_TEXT_SIZE) {
    throw new Error(`Diagram too large: more than ${MAX_TEXT_SIZE} characters`);
  }
  const theme = parseMermaidTheme(preamble);
  const mermaid = await load();
  signal?.throwIfAborted();
  assertDrawable(typeOf(mermaid, source), source);
  return inTurn(() => {
    signal?.throwIfAborted();
    return withTimeout(
      configure(mermaid, source, theme).then((background) => draw(mermaid, source, background)),
    );
  });
}
