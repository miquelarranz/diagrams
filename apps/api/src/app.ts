import type { User } from "@diagrams/shared";
import { healthSchema, THEMES } from "@diagrams/shared";
import { Hono } from "hono";
import type { EventBus } from "./events";
import { authRoutes } from "./handlers/auth";
import { eventsRoutes } from "./handlers/events";
import { inviteAcceptRoutes, inviteAdminRoutes } from "./handlers/invites";
import { libraryRoutes } from "./handlers/library";
import { type AuthEnv, requireAuth } from "./handlers/require-auth";
import { publicShareRoutes, shareRoutes } from "./handlers/shares";
import { templateRoutes } from "./handlers/templates";
import { themeRoutes } from "./handlers/themes";
import { tokenRoutes } from "./handlers/tokens";
import { transferRoutes } from "./handlers/transfer";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import type { RenderService } from "./render/render-service";
import { renderRoutes } from "./render/routes";
import type { AuthService } from "./services/auth";
import type { InviteService } from "./services/invites";
import type { LibraryService } from "./services/library";
import type { OAuthService } from "./services/oauth";
import type { ShareService } from "./services/shares";
import type { TemplateService } from "./services/templates";
import type { ThemeService } from "./services/themes";
import { createTransferService } from "./services/transfer";

export interface AppDeps {
  auth: AuthService;
  invites: InviteService;
  library: LibraryService;
  /** Mounts theme CRUD and applies themes (own, else default) when rendering. */
  themes?: ThemeService;
  /** Mounts template CRUD (built-in starters plus the user's own). */
  templates?: TemplateService;
  /** Mounts share-link routes: owner routes behind the guard, `/public/shares/*` open. */
  shares?: ShareService;
  /** Mounts `/oauth/grants`; token routes are always mounted. */
  oauth?: OAuthService;
  /** Mounts GET /events (SSE) behind the guard. */
  events?: EventBus;
  /** Set in AUTH_MODE=none: every request acts as this user. */
  localUser?: User | null;
  /** Local mode (filesystem store): health reports it so the web app hides accounts and sharing. */
  local?: boolean;
  secureCookie?: boolean;
  /** Failed logins allowed per source per window. */
  /** Shared with the OAuth sign-in page so both count failed passwords together. */
  loginLimiter?: RateLimiter;
  loginFailureLimit?: number;
  loginWindowMs?: number;
  /** Mounts POST /render behind the session guard. */
  render?: { service: RenderService; maxBodyBytes: number; rateLimiter?: RateLimiter };
}

export function createApp(deps: AppDeps) {
  const app = new Hono<AuthEnv>();
  const guard = requireAuth(deps.auth, deps.localUser ?? null);
  const loginLimiter =
    deps.loginLimiter ??
    createRateLimiter(deps.loginFailureLimit ?? 5, deps.loginWindowMs ?? 15 * 60_000);

  // Open routes: health, login and invite acceptance only. Everything registered after the guard needs a session.
  app.get("/health", (c) =>
    c.json(healthSchema.parse(deps.local ? { status: "ok", mode: "local" } : { status: "ok" })),
  );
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
  // Public share routes: a token reaches one diagram and nothing else.
  if (deps.shares) app.route("/", publicShareRoutes(deps.shares, deps.render?.service));
  app.use("*", guard);
  // Without a theme service only the built-in themes exist.
  if (!deps.themes) app.get("/themes", (c) => c.json(THEMES));
  app.route("/", tokenRoutes(deps.auth, deps.oauth));
  app.route("/", libraryRoutes(deps.library));
  app.route("/", transferRoutes(createTransferService(deps.library)));
  if (deps.themes) app.route("/", themeRoutes(deps.themes));
  if (deps.templates) app.route("/", templateRoutes(deps.templates));
  if (deps.events) app.route("/", eventsRoutes(deps.events));
  if (deps.shares) app.route("/", shareRoutes(deps.shares));
  app.route("/invites", inviteAdminRoutes(deps.invites));

  if (deps.render)
    app.route(
      "/",
      renderRoutes(
        deps.render.service,
        deps.render.maxBodyBytes,
        deps.render.rateLimiter,
        deps.themes,
      ),
    );

  return app;
}
