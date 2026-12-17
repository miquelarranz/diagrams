import { loginSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { clientKey, type RateLimiter } from "../rate-limit";
import type { AuthService } from "../services/auth";
import { error } from "./errors";
import { type AuthEnv, SESSION_COOKIE } from "./require-auth";

export const INVALID_CREDENTIALS = "invalid username or password";

/** `POST /auth/login` (open), `POST /auth/logout` and `GET /auth/me` (behind `requireAuth`). */
export function authRoutes(options: {
  auth: AuthService;
  loginLimiter: RateLimiter;
  secureCookie: boolean;
  requireAuth: ReturnType<typeof import("./require-auth").requireAuth>;
}) {
  const app = new Hono<AuthEnv>();

  app.post("/login", async (c) => {
    const key = clientKey(c.req.raw);
    const blocked = options.loginLimiter.peek(key);
    if (!blocked.ok) {
      return c.json(error("rate_limited", "too many failed attempts, try again later"), 429, {
        "retry-after": String(blocked.retryAfterSeconds),
      });
    }
    const body = loginSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json(error("invalid_request", "username and password required"), 400);
    const user = await options.auth.login(body.data.username, body.data.password);
    if (!user) {
      options.loginLimiter.hit(key);
      return c.json(error("invalid_credentials", INVALID_CREDENTIALS), 401);
    }
    options.loginLimiter.reset(key);
    setCookie(c, SESSION_COOKIE, options.auth.createSession(user), {
      httpOnly: true,
      secure: options.secureCookie,
      sameSite: "Lax",
      path: "/",
      maxAge: options.auth.sessionTtlSeconds,
    });
    return c.json(user);
  });

  app.post("/logout", options.requireAuth, (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.body(null, 204);
  });

  app.get("/me", options.requireAuth, (c) => c.json(c.get("user")));

  return app;
}
