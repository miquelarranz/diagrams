import type { User } from "@diagrams/shared";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { AuthScope, AuthService } from "../services/auth";
import { error } from "./errors";

export const SESSION_COOKIE = "diagrams_session";

export type AuthEnv = { Variables: { user: User; scope: AuthScope } };

/** The REST calls the MCP tools make; a token (personal or OAuth) may make these and nothing else. */
const MCP_ROUTES: { method: string; path: RegExp }[] = [
  { method: "GET", path: /^\/auth\/me$/ },
  { method: "GET", path: /^\/themes$/ },
  { method: "GET", path: /^\/templates$/ },
  { method: "GET", path: /^\/folders$/ },
  { method: "GET", path: /^\/diagrams$/ },
  { method: "POST", path: /^\/diagrams$/ },
  { method: "GET", path: /^\/diagrams\/[^/]+$/ },
  { method: "PUT", path: /^\/diagrams\/[^/]+$/ },
  { method: "POST", path: /^\/diagrams\/[^/]+\/move$/ },
];
const mcpMayCall = (method: string, path: string) =>
  MCP_ROUTES.some((r) => r.method === method && r.path.test(path));

/**
 * 401 without a valid session or token. A request that sends an `Authorization` header is judged
 * by the token alone (a bad one is 401 even next to a good cookie); a token may only call the
 * routes above (403 otherwise). With `localUser` (AUTH_MODE=none) every request is that user.
 */
export const requireAuth = (
  auth: AuthService,
  localUser: User | null,
): MiddlewareHandler<AuthEnv> =>
  createMiddleware<AuthEnv>(async (c, next) => {
    if (localUser) {
      c.set("user", localUser);
      c.set("scope", "full");
      return next();
    }
    const header = c.req.header("authorization");
    if (header !== undefined) {
      const match = /^Bearer (\S+)$/i.exec(header);
      const user = match?.[1] ? await auth.verifyToken(match[1]) : null;
      if (!user) return c.json(error("unauthorized", "invalid or revoked token"), 401);
      if (!mcpMayCall(c.req.method, c.req.path)) {
        return c.json(error("forbidden", "this token cannot call this route"), 403);
      }
      c.set("user", user);
      c.set("scope", "mcp");
      return next();
    }
    const cookie = getCookie(c, SESSION_COOKIE);
    const user = cookie ? await auth.verifySession(cookie) : null;
    if (!user) return c.json(error("unauthorized", "sign in required"), 401);
    c.set("user", user);
    c.set("scope", "full");
    return next();
  });
