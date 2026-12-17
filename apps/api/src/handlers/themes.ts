import { createThemeSchema, updateThemeSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { z } from "zod";
import { ThemeError, type ThemeService } from "../services/themes";
import { error } from "./errors";
import type { AuthEnv } from "./require-auth";

const uuid = z.uuid();
const STATUS = { not_found: 404, in_use: 409 } as const;
const CODE = { not_found: "not_found", in_use: "theme_in_use" } as const;

/** Theme CRUD. Mounted behind the auth guard: every call is scoped to `c.get("user")`. */
export function themeRoutes(themes: ThemeService) {
  const app = new Hono<AuthEnv>();

  app.onError((err, c) => {
    if (err instanceof ThemeError) {
      return c.json(error(CODE[err.kind], err.message), STATUS[err.kind]);
    }
    throw err;
  });

  const parse = async <S extends z.ZodType>(c: import("hono").Context, schema: S) => {
    const raw = await c.req.json().catch(() => undefined);
    if (raw === undefined) {
      return { response: c.json(error("invalid_request", "malformed JSON"), 400) } as const;
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const message = parsed.error.issues
        .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
        .join("; ");
      return { response: c.json(error("invalid_request", message), 422) } as const;
    }
    return { data: parsed.data as z.infer<S> } as const;
  };

  const notFound = (c: import("hono").Context) =>
    c.json(error(CODE.not_found, "theme not found"), 404);

  app.get("/themes", async (c) => c.json(await themes.list(c.get("user").id)));

  app.post("/themes", async (c) => {
    const b = await parse(c, createThemeSchema);
    if (!b.data) return b.response;
    return c.json(await themes.create(c.get("user").id, b.data), 201);
  });

  app.get("/themes/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return notFound(c);
    return c.json(await themes.get(c.get("user").id, id));
  });

  app.patch("/themes/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return notFound(c);
    const b = await parse(c, updateThemeSchema);
    if (!b.data) return b.response;
    return c.json(await themes.update(c.get("user").id, id, b.data));
  });

  app.delete("/themes/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return notFound(c);
    await themes.delete(c.get("user").id, id);
    return c.body(null, 204);
  });

  return app;
}
