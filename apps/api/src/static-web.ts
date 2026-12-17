import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Hono } from "hono";

/**
 * Serves the built web app: files from `dir`, and index.html for any other GET that is
 * not a file (client-side routes). Register it first (it is public, ahead of any auth): the fallback only answers browser
 * navigations (Accept: text/html), so API clients never get the app shell.
 */
export function mountWeb(
  // biome-ignore lint/suspicious/noExplicitAny: works with any app environment
  app: Hono<any>,
  dir: string,
): void {
  // serveStatic resolves its root against the working directory.
  const root = relative(process.cwd(), dir) || ".";
  const index = readFileSync(join(dir, "index.html"), "utf8");
  app.use("*", serveStatic({ root }));
  app.get("*", (c, next) => {
    // A missing file (has an extension) is a real 404, not the app shell.
    if (/\.[a-z0-9]+$/i.test(c.req.path)) return c.notFound();
    if (!c.req.header("accept")?.includes("text/html")) return next();
    return c.html(index);
  });
}
