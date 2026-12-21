import { createTemplateSchema, updateTemplateSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { z } from "zod";
import { TemplateError, type TemplateService } from "../services/templates";
import { error } from "./errors";
import type { AuthEnv } from "./require-auth";

const uuid = z.uuid();
const STATUS = { not_found: 404, duplicate_name: 409 } as const;
const CODE = { not_found: "not_found", duplicate_name: "duplicate_template_name" } as const;

/** Template CRUD. Mounted behind the auth guard: every call is scoped to `c.get("user")`. */
export function templateRoutes(templates: TemplateService) {
  const app = new Hono<AuthEnv>();

  app.onError((err, c) => {
    if (err instanceof TemplateError) {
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
    c.json(error(CODE.not_found, "template not found"), 404);

  app.get("/templates", async (c) => c.json(await templates.list(c.get("user").id)));

  app.post("/templates", async (c) => {
    const b = await parse(c, createTemplateSchema);
    if (!b.data) return b.response;
    return c.json(await templates.create(c.get("user").id, b.data), 201);
  });

  app.get("/templates/:id", async (c) => {
    const id = c.req.param("id");
    // Not a uuid: only a built-in's id can match; the service answers 404 for the rest.
    return c.json(await templates.get(c.get("user").id, id));
  });

  app.patch("/templates/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return notFound(c);
    const b = await parse(c, updateTemplateSchema);
    if (!b.data) return b.response;
    return c.json(await templates.update(c.get("user").id, id, b.data));
  });

  app.delete("/templates/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success) return notFound(c);
    await templates.delete(c.get("user").id, id);
    return c.body(null, 204);
  });

  return app;
}
