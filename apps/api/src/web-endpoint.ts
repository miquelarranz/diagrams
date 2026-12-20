import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { Hono } from "hono";
import { MCP_PATH } from "./mcp-endpoint";
import { OAUTH_SEGMENTS } from "./oauth-endpoint";

interface InnerApp {
  fetch: (request: Request) => Response | Promise<Response>;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json",
};

/** First path segments that belong to the API, never to the web app. */
const API_SEGMENTS = new Set(["health", MCP_PATH.slice(1), ...OAUTH_SEGMENTS]);

async function readInside(dir: string, urlPath: string): Promise<Buffer | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const file = normalize(join(dir, decoded));
  if (file !== dir && !file.startsWith(dir + sep)) return null;
  try {
    return await readFile(file);
  } catch {
    return null;
  }
}

/**
 * Serves the built web app from `dir` in front of `api` (the single-image setup). `/api/*` is the
 * API with the prefix stripped (what the web app calls); `/mcp`, the OAuth paths and `/health`
 * go straight to the API; other GETs get a file, or `index.html` so client routes work.
 */
export function withWeb(api: InnerApp, dir: string): Hono {
  const root = normalize(dir);
  const app = new Hono();
  app.all("*", async (c) => {
    const url = new URL(c.req.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      url.pathname = url.pathname.slice(4) || "/";
      const { method, headers } = c.req.raw;
      const hasBody = method !== "GET" && method !== "HEAD";
      return api.fetch(
        new Request(url, {
          method,
          headers,
          ...(hasBody ? { body: c.req.raw.body, duplex: "half" } : {}),
        } as RequestInit),
      );
    }
    const first = url.pathname.split("/")[1] ?? "";
    if (API_SEGMENTS.has(first) || (c.req.method !== "GET" && c.req.method !== "HEAD")) {
      return api.fetch(c.req.raw);
    }
    const filePath = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = await readInside(root, filePath);
    if (file) {
      const type = TYPES[extname(filePath)] ?? "application/octet-stream";
      return c.body(new Uint8Array(file), 200, { "content-type": type });
    }
    // A missing asset is a 404; a path without an extension is a client route.
    if (extname(url.pathname) !== "") return c.notFound();
    const index = await readInside(root, "/index.html");
    return index ? c.html(index.toString("utf8")) : c.notFound();
  });
  return app;
}
