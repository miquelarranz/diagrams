import { createAccessTokenInputSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthService } from "../services/auth";
import type { OAuthService } from "../services/oauth";
import { error } from "./errors";
import type { AuthEnv } from "./require-auth";

const uuid = z.uuid();

/**
 * Personal access tokens and connector grants. Mounted behind the guard; a token cannot call
 * these (see `MCP_ROUTES`), so only a signed-in session manages them.
 */
export function tokenRoutes(auth: AuthService, oauth?: OAuthService) {
  const app = new Hono<AuthEnv>();

  app.get("/tokens", async (c) => c.json(await auth.listTokens(c.get("user").id)));

  app.post("/tokens", async (c) => {
    const body = createAccessTokenInputSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json(error("invalid_request", "name is required (1-100 chars)"), 422);
    return c.json(await auth.createToken(c.get("user").id, body.data.name), 201);
  });

  app.delete("/tokens/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success || !(await auth.revokeToken(c.get("user").id, id))) {
      return c.json(error("not_found", "no such token"), 404);
    }
    return c.body(null, 204);
  });

  app.get("/oauth/grants", async (c) =>
    c.json(oauth ? await oauth.listGrants(c.get("user").id) : []),
  );

  app.delete("/oauth/grants/:id", async (c) => {
    const id = c.req.param("id");
    if (!uuid.safeParse(id).success || !oauth || !(await oauth.revokeGrant(c.get("user").id, id))) {
      return c.json(error("not_found", "no such grant"), 404);
    }
    return c.body(null, 204);
  });

  return app;
}
