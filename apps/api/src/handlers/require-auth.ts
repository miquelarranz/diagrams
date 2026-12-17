import type { User } from "@diagrams/shared";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { AuthService } from "../services/auth";
import { error } from "./errors";

export const SESSION_COOKIE = "diagrams_session";

export type AuthEnv = { Variables: { user: User } };

/** 401 without a valid session. With `localUser` (AUTH_MODE=none) every request is that user. */
export const requireAuth = (auth: AuthService, localUser: User | null) =>
  createMiddleware<AuthEnv>(async (c, next) => {
    if (localUser) {
      c.set("user", localUser);
      return next();
    }
    const cookie = getCookie(c, SESSION_COOKIE);
    const user = cookie ? await auth.verifySession(cookie) : null;
    if (!user) return c.json(error("unauthorized", "sign in required"), 401);
    c.set("user", user);
    return next();
  });
