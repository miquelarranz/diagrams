import { createHash } from "node:crypto";
import { buildPreamble, type RenderRequest, STYLE_BLOCK_START } from "@diagrams/shared";
import { LruCache } from "./lru-cache";
import { insertPreamble } from "./preamble";
import { RenderError, type Renderer, type RenderResult } from "./renderer";

export interface RenderOptions {
  maxSourceBytes: number;
  timeoutMs: number;
  cacheSize: number;
  /** themeId -> PlantUML preamble. Empty until themes exist. */
  themes?: Record<string, string>;
}

// A directive line (starts with `!`) that mentions a URL scheme. Remote includes are an SSRF
// risk; the server runs with a sandbox profile as well, this gives a clear 422 up front.
const REMOTE_DIRECTIVE = /^\s*!.*\b[a-z][a-z0-9+.-]*:\/\//i;

function findRemoteInclude(source: string): number | undefined {
  const lines = source.split(/\r?\n/);
  const i = lines.findIndex((l) => REMOTE_DIRECTIVE.test(l));
  return i === -1 ? undefined : i + 1;
}

/** Formats the web app draws itself, so there is no renderer for them here. */
export const BROWSER_FORMATS: Record<string, string> = { mermaid: "Mermaid" };

export class RenderService {
  private readonly cache: LruCache<RenderResult>;

  constructor(
    private readonly renderers: Record<string, Renderer>,
    private readonly opts: RenderOptions,
  ) {
    this.cache = new LruCache(opts.cacheSize);
  }

  /** Refuses a format the browser draws. */
  assertServerFormat(format: string): void {
    const name = BROWSER_FORMATS[format];
    if (name) {
      throw new RenderError(
        "unsupported_format",
        `${name} is drawn in the browser, not by the server`,
      );
    }
  }

  /**
   * `opts.preamble` is the already-resolved theme text (per user, so the service cannot look it up
   * itself). Without it, `req.themeId` is looked up in the static `themes` option.
   * `req.style` goes after that theme text, so it wins over the theme.
   */
  async render(req: RenderRequest, opts: { preamble?: string } = {}): Promise<RenderResult> {
    this.assertServerFormat(req.format);
    const renderer = this.renderers[req.format];
    if (!renderer) {
      const known = Object.keys(this.renderers).join(", ");
      throw new RenderError(
        "unsupported_format",
        `No renderer for format "${req.format}". Supported: ${known}`,
      );
    }
    if (Buffer.byteLength(req.source, "utf8") > this.opts.maxSourceBytes) {
      throw new RenderError("too_large", `Source exceeds ${this.opts.maxSourceBytes} bytes`);
    }
    const remoteLine = findRemoteInclude(req.source);
    if (remoteLine !== undefined) {
      throw new RenderError("forbidden_include", "Remote !include is not allowed", remoteLine);
    }

    let preamble = opts.preamble ?? "";
    if (opts.preamble !== undefined) {
      const line = findRemoteInclude(opts.preamble);
      if (line !== undefined) {
        throw new RenderError("forbidden_include", "Remote !include is not allowed in a theme");
      }
    } else if (req.themeId !== undefined) {
      const theme = this.opts.themes?.[req.themeId];
      if (theme === undefined) {
        throw new RenderError("invalid_source", `Unknown theme "${req.themeId}"`);
      }
      preamble = theme;
    }
    // The one place the final preamble is put together: theme text, then the diagram's style.
    preamble = buildPreamble(req.style ?? {}, preamble);
    // A style block (the diagram's, or one saved in the theme) always applies; other theme text
    // only to a source that opens with `@start...`.
    const styled = preamble.split("\n").some((l) => l.trim() === STYLE_BLOCK_START);
    const text = styled
      ? insertPreamble(req.source, preamble.split("\n"))
      : withPreamble(preamble, req.source);

    const added = text === req.source ? 0 : preamble.split("\n").length;
    const key = createHash("sha256").update(`${req.format}\0${req.output}\0${text}`).digest("hex");
    const hit = this.cache.get(key);
    if (hit) return withSourceLines(hit, added);

    const result = await this.withTimeout((signal) => renderer.render(text, req.output, signal));
    this.cache.set(key, result);
    return withSourceLines(result, added);
  }

  private async withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const ac = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ac.abort();
        reject(new RenderError("timeout", `Rendering exceeded ${this.opts.timeoutMs} ms`));
      }, this.opts.timeoutMs);
    });
    try {
      return await Promise.race([fn(ac.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * PlantUML marks each SVG element with its line in the text it rendered. The web app finds elements
 * in the source as written, so the `added` preamble lines are taken off again. A line inside the
 * preamble has no place in the source, so its mark goes.
 */
function withSourceLines(result: RenderResult, added: number): RenderResult {
  if (added === 0 || result.contentType !== "image/svg+xml") return result;
  const svg = new TextDecoder()
    .decode(result.body)
    .replace(/ data-source-line="(\d+)"/g, (_, n) =>
      Number(n) > added ? ` data-source-line="${Number(n) - added}"` : "",
    );
  return { ...result, body: new TextEncoder().encode(svg) };
}

/** Inserts the preamble right after `@startuml` so it applies to the diagram. */
function withPreamble(preamble: string, source: string): string {
  if (!preamble) return source;
  return source.replace(/^(\s*@start\w+[^\n]*\n?)/i, `$1${preamble}\n`);
}
