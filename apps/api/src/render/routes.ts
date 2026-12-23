import { type DiagramFormat, renderRequestSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { error } from "../handlers/errors";
import type { AuthEnv } from "../handlers/require-auth";
import { type RateLimiter, rateLimitByUser } from "../rate-limit";
import type { ThemeService } from "../services/themes";
import type { RenderService } from "./render-service";
import { RenderError, type RenderErrorKind } from "./renderer";

const STATUS: Record<RenderErrorKind, 413 | 422 | 502 | 504> = {
  invalid_source: 422,
  unsupported_format: 422,
  forbidden_include: 422,
  too_large: 413,
  timeout: 504,
  unavailable: 502,
};

/** `POST /render`. Mount it after the session guard. */
export function renderRoutes(
  service: RenderService,
  maxBodyBytes: number,
  rateLimiter?: RateLimiter,
  themes?: ThemeService,
) {
  const app = new Hono<AuthEnv>();
  if (rateLimiter) app.use("/render", rateLimitByUser(rateLimiter, "render requests"));
  app.use(
    "/render",
    bodyLimit({
      maxSize: maxBodyBytes,
      onError: (c) => c.json(error("too_large", "request body too large"), 413),
    }),
  );
  app.post("/render", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = renderRequestSchema.safeParse(body);
    if (!parsed.success) {
      const message = parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      return c.json(error("invalid_request", message), 400);
    }
    try {
      // A given preamble wins over everything. Else the theme text (the diagram's own theme, else
      // the user's default for the format) with the diagram's style after it.
      const { themeId, preamble: raw, style, ...req } = parsed.data;
      // Before the theme lookup, which would answer about the theme instead of the format.
      service.assertServerFormat(req.format);
      let result: Awaited<ReturnType<RenderService["render"]>>;
      if (raw !== undefined) {
        result = await service.render(req, { preamble: raw });
      } else if (themes) {
        const preamble = await themes.preambleFor(
          c.get("user").id,
          req.format as DiagramFormat,
          themeId,
        );
        if (preamble === null) {
          throw new RenderError("invalid_source", `Unknown theme "${themeId}"`);
        }
        result = await service.render({ ...req, style }, { preamble });
      } else {
        result = await service.render({ ...req, themeId, style });
      }
      return c.body(result.body as Uint8Array<ArrayBuffer>, 200, {
        "content-type": result.contentType,
      });
    } catch (err) {
      if (err instanceof RenderError) {
        return c.json(
          { ...error(err.kind, err.message), ...(err.line ? { line: err.line } : {}) },
          STATUS[err.kind],
        );
      }
      throw err;
    }
  });
  return app;
}
