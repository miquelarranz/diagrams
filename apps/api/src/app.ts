import type { User } from "@diagrams/shared";
import { healthSchema } from "@diagrams/shared";
import { Hono } from "hono";
import { authRoutes } from "./handlers/auth";
import { inviteAcceptRoutes, inviteAdminRoutes } from "./handlers/invites";
import { libraryRoutes } from "./handlers/library";
import { type AuthEnv, requireAuth } from "./handlers/require-auth";
import { createRateLimiter } from "./rate-limit";
import type { RenderService } from "./render/render-service";
import { renderRoutes } from "./render/routes";
import type { AuthService } from "./services/auth";
import type { InviteService } from "./services/invites";
import type { LibraryService } from "./services/library";
import { mountWeb } from "./static-web";

export interface AppDeps {
  /** Directory of the built web app; when set the API serves it too (public, ahead of the guard). */
  webDist?: string;
  auth: AuthService;
  invites: InviteService;
  library: LibraryService;
  /** Set in AUTH_MODE=none: every request acts as this user. */
  localUser?: User | null;
  secureCookie?: boolean;
  /** Failed logins allowed per source per window. */
  loginFailureLimit?: number;
  loginWindowMs?: number;
  /** Mounts POST /render behind the session guard. */
  render?: { service: RenderService; maxBodyBytes: number };
}

export function createApp(deps: AppDeps) {
  const app = new Hono<AuthEnv>();
  const guard = requireAuth(deps.auth, deps.localUser ?? null);
  const loginLimiter = createRateLimiter(
    deps.loginFailureLimit ?? 5,
    deps.loginWindowMs ?? 15 * 60_000,
  );

  // Open routes: health, login and invite acceptance only. Everything registered after the guard needs a session.
  // Public: the web app and its assets must load before sign-in.
  if (deps.webDist) mountWeb(app, deps.webDist);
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
  app.route(
    "/auth",
    inviteAcceptRoutes({
      invites: deps.invites,
      auth: deps.auth,
      limiter: createRateLimiter(deps.loginFailureLimit ?? 5, deps.loginWindowMs ?? 15 * 60_000),
      secureCookie: deps.secureCookie ?? true,
    }),
  );
  app.use("*", guard);
  app.route("/", libraryRoutes(deps.library));
  app.route("/invites", inviteAdminRoutes(deps.invites));

  if (deps.render) app.route("/", renderRoutes(deps.render.service, deps.render.maxBodyBytes));

  return app;
}
