import {
  createDiagramSchema,
  createFolderSchema,
  moveDiagramSchema,
  moveFolderSchema,
  renameFolderSchema,
  restoreRevisionSchema,
  updateDiagramSchema,
} from "@diagrams/shared";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { LimitError } from "../limits";
import { LibraryError, type LibraryService } from "../services/library";
import type { TemplateService } from "../services/templates";
import { error, limitError } from "./errors";
import type { AuthEnv } from "./require-auth";

const STATUS = {
  not_found: 404,
  conflict: 409,
  cycle: 422,
  not_empty: 409,
  invalid_theme: 422,
  invalid_name: 422,
} as const;
const CODE = {
  not_found: "not_found",
  conflict: "version_conflict",
  cycle: "invalid_move",
  not_empty: "folder_not_empty",
  invalid_theme: "invalid_theme",
  invalid_name: "invalid_name",
} as const;

const uuid = z.uuid();
const NOT_FOUND = { error: "not_found", message: "not found" };

/** Folder and diagram routes. Mounted behind the auth guard: every call is scoped to `c.get("user")`. */
export function libraryRoutes(library: LibraryService, templates?: TemplateService) {
  const app = new Hono<AuthEnv>();

  /** Runs a service call, mapping `LibraryError` to its HTTP status. */
  const run = async (c: Context<AuthEnv>, fn: () => Promise<Response>) => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof LibraryError) {
        return c.json(error(CODE[err.kind], err.message), STATUS[err.kind]);
      }
      if (err instanceof LimitError) return c.json(limitError(err), 422);
      throw err;
    }
  };

  /** A path id that is not a UUID can never exist: answer 404 like any other missing row. */
  const badId = (c: Context, ...ids: (string | undefined)[]) =>
    ids.some((id) => !uuid.safeParse(id).success) ? c.json(NOT_FOUND, 404) : null;

  /** Malformed JSON and an invalid `style` are a 400, any other body that fails the schema a 422. */
  const parse = async <S extends z.ZodType>(
    c: Context,
    schema: S,
  ): Promise<
    { data: z.infer<S>; response?: undefined } | { data?: undefined; response: Response }
  > => {
    const raw = await c.req.json().catch(() => undefined);
    if (raw === undefined) {
      return { response: c.json(error("invalid_request", "malformed JSON"), 400) };
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const message = parsed.error.issues
        .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
        .join("; ");
      const status = parsed.error.issues.some((i) => i.path[0] === "style") ? 400 : 422;
      return { response: c.json(error("invalid_request", message), status) };
    }
    return { data: parsed.data };
  };

  // Folders
  app.get("/folders", async (c) => c.json(await library.listFolders(c.get("user").id)));

  app.post("/folders", async (c) => {
    const b = await parse(c, createFolderSchema);
    if (!b.data) return b.response;
    const input = b.data;
    return run(c, async () => c.json(await library.createFolder(c.get("user").id, input), 201));
  });

  app.patch("/folders/:id", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    const b = await parse(c, renameFolderSchema);
    if (!b.data) return b.response;
    const { name } = b.data;
    return run(c, async () => c.json(await library.renameFolder(c.get("user").id, id, name)));
  });

  app.post("/folders/:id/move", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    const b = await parse(c, moveFolderSchema);
    if (!b.data) return b.response;
    const { parentId } = b.data;
    return run(c, async () => c.json(await library.moveFolder(c.get("user").id, id, parentId)));
  });

  app.delete("/folders/:id", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    const confirm = c.req.query("confirm") === "true";
    return run(c, async () => {
      await library.deleteFolder(c.get("user").id, id, confirm);
      return c.body(null, 204);
    });
  });

  // Diagrams
  app.get("/diagrams", async (c) => {
    const raw = c.req.query("folderId");
    if (raw !== undefined && raw !== "root" && !uuid.safeParse(raw).success) {
      return c.json(NOT_FOUND, 404);
    }
    const filter = raw === undefined ? undefined : { folderId: raw === "root" ? null : raw };
    return run(c, async () => c.json(await library.listDiagrams(c.get("user").id, filter)));
  });

  app.get("/search", async (c) => {
    const q = c.req.query("q") ?? "";
    if (q.length > 200) return c.json(error("invalid_request", "q: too long"), 422);
    return c.json(await library.searchDiagrams(c.get("user").id, q));
  });

  app.post("/diagrams", async (c) => {
    const b = await parse(c, createDiagramSchema);
    if (!b.data) return b.response;
    const input = b.data;
    // A diagram sent without a source is a blank one; `""` asks for an empty one.
    const raw = (await c.req.json()) as { source?: unknown };
    return run(c, async () => {
      const userId = c.get("user").id;
      const source =
        raw.source === undefined && templates
          ? await templates.blankSource(userId, input.format)
          : input.source;
      return c.json(await library.createDiagram(userId, { ...input, source }), 201);
    });
  });

  app.get("/diagrams/:id", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    return run(c, async () => c.json(await library.getDiagram(c.get("user").id, id)));
  });

  app.put("/diagrams/:id", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    const b = await parse(c, updateDiagramSchema);
    if (!b.data) return b.response;
    const input = b.data;
    return run(c, async () => c.json(await library.saveDiagram(c.get("user").id, id, input)));
  });

  app.post("/diagrams/:id/move", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    const b = await parse(c, moveDiagramSchema);
    if (!b.data) return b.response;
    const { folderId } = b.data;
    return run(c, async () => c.json(await library.moveDiagram(c.get("user").id, id, folderId)));
  });

  app.delete("/diagrams/:id", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    return run(c, async () => {
      await library.deleteDiagram(c.get("user").id, id);
      return c.body(null, 204);
    });
  });

  // Revisions
  app.get("/diagrams/:id/revisions", async (c) => {
    const id = c.req.param("id");
    const bad = badId(c, id);
    if (bad) return bad;
    return run(c, async () => c.json(await library.listRevisions(c.get("user").id, id)));
  });

  const versionParam = (c: Context) => {
    const v = Number(c.req.param("version"));
    return Number.isInteger(v) && v > 0 ? v : null;
  };

  app.get("/diagrams/:id/revisions/:version", async (c) => {
    const id = c.req.param("id");
    const version = versionParam(c);
    if (badId(c, id) || version === null) return c.json(NOT_FOUND, 404);
    return run(c, async () => c.json(await library.getRevision(c.get("user").id, id, version)));
  });

  app.post("/diagrams/:id/revisions/:version/restore", async (c) => {
    const id = c.req.param("id");
    const version = versionParam(c);
    if (badId(c, id) || version === null) return c.json(NOT_FOUND, 404);
    const b = await parse(c, restoreRevisionSchema);
    if (!b.data) return b.response;
    const { expectedVersion } = b.data;
    return run(c, async () =>
      c.json(await library.restoreRevision(c.get("user").id, id, version, expectedVersion)),
    );
  });

  return app;
}
