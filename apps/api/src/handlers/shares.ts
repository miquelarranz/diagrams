import { Hono } from "hono";
import { z } from "zod";
import { LimitError } from "../limits";
import type { RenderService } from "../render/render-service";
import { RenderError } from "../render/renderer";
import type { ShareService } from "../services/shares";
import { error, limitError } from "./errors";
import type { AuthEnv } from "./require-auth";

const uuid = z.uuid();
const notFound = { error: "not_found", message: "not found" };

/** Owner routes: create, list and revoke links. Mount behind the auth guard. */
export function shareRoutes(shares: ShareService) {
  const app = new Hono<AuthEnv>();

  app.post("/diagrams/:id/shares", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return c.json(notFound, 404);
    try {
      const link = await shares.create(c.get("user").id, id);
      return link ? c.json(link, 201) : c.json(notFound, 404);
    } catch (err) {
      if (err instanceof LimitError) return c.json(limitError(err), 422);
      throw err;
    }
  });

  app.get("/diagrams/:id/shares", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return c.json(notFound, 404);
    const links = await shares.list(c.get("user").id, id);
    return links ? c.json(links) : c.json(notFound, 404);
  });

  app.delete("/diagrams/:id/shares/:token", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return c.json(notFound, 404);
    const ok = await shares.revoke(c.get("user").id, id, c.req.param("token"));
    return ok ? c.body(null, 204) : c.json(notFound, 404);
  });

  return app;
}

/**
 * Public routes, no session. A token reaches one diagram: its title and its rendered image, or for
 * a format the browser draws (Mermaid) what the page needs to draw it. A PlantUML source is never
 * returned. Every miss (unknown, revoked, malformed) is the same 404.
 */
export function publicShareRoutes(shares: ShareService, render?: RenderService) {
  const app = new Hono();

  app.get("/public/shares/:token", async (c) => {
    const diagram = await shares.resolve(c.req.param("token"));
    if (!diagram) return c.json(notFound, 404);
    return c.json(diagram, 200, { "cache-control": "no-store" });
  });

  if (render) {
    app.get("/public/shares/:token/image", async (c) => {
      const found = await shares.resolveForRender(c.req.param("token"));
      if (!found) return c.json(notFound, 404);
      const { diagram, preamble } = found;
      try {
        const result = await render.render(
          { source: diagram.source, format: diagram.format, output: "svg", style: diagram.style },
          preamble === undefined ? {} : { preamble },
        );
        // PlantUML SVG can carry links or scripts. It is served as an image only, and the headers
        // stop a script from running if someone opens the URL directly.
        return c.body(result.body as Uint8Array<ArrayBuffer>, 200, {
          "content-type": result.contentType,
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          "x-content-type-options": "nosniff",
          "cache-control": "no-store",
        });
      } catch (err) {
        if (err instanceof RenderError) {
          const status = err.kind === "unavailable" ? 502 : err.kind === "timeout" ? 504 : 422;
          return c.json(error(err.kind, err.message), status);
        }
        throw err;
      }
    });
  }

  return app;
}
