import { acceptInviteSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { clientKey, type RateLimiter } from "../rate-limit";
import type { AuthService } from "../services/auth";
import { InviteInvalidError, type InviteService, UsernameTakenError } from "../services/invites";
import { error } from "./errors";
import type { AuthEnv } from "./require-auth";
import { startSession } from "./session";

export const INVITE_INVALID = "this invite is expired, used or revoked";

/** 403 unless the signed-in user is the owner. Register after the session guard. */
export const requireOwner = createMiddleware<AuthEnv>(async (c, next) => {
  if (c.get("user").role !== "owner") {
    return c.json(error("forbidden", "only the owner can manage invites"), 403);
  }
  return next();
});

/** Open routes (mounted under `/auth`): check an invite and accept it. The token is the credential. */
export function inviteAcceptRoutes(options: {
  invites: InviteService;
  auth: AuthService;
  limiter: RateLimiter;
  secureCookie: boolean;
}) {
  const app = new Hono();

  app.get("/invites/:token", async (c) => {
    if (!(await options.invites.check(c.req.param("token")))) {
      return c.json(error("invite_invalid", INVITE_INVALID), 404);
    }
    return c.json({ valid: true });
  });

  app.post("/invites/:token/accept", async (c) => {
    const key = clientKey(c.req.raw);
    const blocked = options.limiter.peek(key);
    if (!blocked.ok) {
      return c.json(error("rate_limited", "too many failed attempts, try again later"), 429, {
        "retry-after": String(blocked.retryAfterSeconds),
      });
    }
    const body = acceptInviteSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json(
        error("invalid_request", "a username and a password of at least 8 characters are required"),
        400,
      );
    }
    try {
      const user = await options.invites.accept(
        c.req.param("token"),
        body.data.username,
        body.data.password,
      );
      options.limiter.reset(key);
      startSession(c, options.auth, user, options.secureCookie);
      return c.json(user, 201);
    } catch (err) {
      if (err instanceof InviteInvalidError) {
        options.limiter.hit(key);
        return c.json(error("invite_invalid", INVITE_INVALID), 404);
      }
      if (err instanceof UsernameTakenError) {
        return c.json(error("username_taken", "that username is already taken"), 409);
      }
      throw err;
    }
  });

  return app;
}

/** Owner-only routes (mounted at `/invites`, behind the guard). */
export function inviteAdminRoutes(invites: InviteService) {
  const app = new Hono<AuthEnv>();
  app.use("*", requireOwner);

  app.post("/", async (c) => c.json(await invites.create(c.get("user")), 201));
  app.get("/", async (c) => c.json(await invites.list(c.get("user"))));
  app.delete("/:id", async (c) => {
    const ok = await invites.revoke(c.get("user"), c.req.param("id"));
    return ok ? c.body(null, 204) : c.json(error("not_found", "invite not found"), 404);
  });
  return app;
}
