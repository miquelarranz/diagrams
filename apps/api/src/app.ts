import type { User } from "@diagrams/shared";
import { healthSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { authRoutes } from "./handlers/auth";
import { libraryRoutes } from "./handlers/library";
import { type AuthEnv, requireAuth } from "./handlers/require-auth";
import { createRateLimiter } from "./rate-limit";
import type { AuthService } from "./services/auth";
import type { LibraryService } from "./services/library";

export interface AppDeps {
  auth: AuthService;
  library: LibraryService;
  /** Set in AUTH_MODE=none: every request acts as this user. */
  localUser?: User | null;
  secureCookie?: boolean;
  /** Failed logins allowed per source per window. */
  loginFailureLimit?: number;
  loginWindowMs?: number;
}

export function createApp(deps: AppDeps) {
  const app = new Hono<AuthEnv>();
  const guard = requireAuth(deps.auth, deps.localUser ?? null);
  const loginLimiter = createRateLimiter(
    deps.loginFailureLimit ?? 5,
    deps.loginWindowMs ?? 15 * 60_000,
  );

  // Open routes: health and login only. Everything registered after the guard needs a session.
  app.get("/health", (c) => c.json(healthSchema.parse({ status: "ok" })));
  app.route(
    "/auth",
    authRoutes({
      auth: deps.auth,
      loginLimiter,
      secureCookie: deps.secureCookie ?? true,
      requireAuth: guard,
    }),
  );
  app.use("*", guard);
  app.route("/", libraryRoutes(deps.library));

  return app;
}
