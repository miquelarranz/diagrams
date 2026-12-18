import { THEMES } from "@diagrams/shared";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { limitsFromConfig, loadConfig } from "./config";
import { createDb } from "./db/client";
import { mcpResourceUrl } from "./handlers/oauth";
import { withMcp } from "./mcp-endpoint";
import { withOAuth } from "./oauth-endpoint";
import { createRateLimiter } from "./rate-limit";
import { PlantUmlRenderer } from "./render/plantuml-renderer";
import { RenderService } from "./render/render-service";
import { createRenderValidator } from "./render/validator";
import { createAuthService } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createOAuthService } from "./services/oauth";
import { createShareService } from "./services/shares";
import { createThemeService } from "./services/themes";
import { createPgInviteStore } from "./store/invites";
import { createPgLibraryStore } from "./store/library-pg";
import { PgOAuthStore } from "./store/oauth-store-pg";
import { createPgShareStore } from "./store/shares-pg";
import { createPgThemeStore } from "./store/themes-pg";
import { createPgTokenStore } from "./store/token-store-pg";
import { createPgUserStore } from "./store/users";

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const { db } = createDb(config.DATABASE_URL);
const users = createPgUserStore(db);
const oauthStore = new PgOAuthStore(db);
const auth = createAuthService({
  users,
  tokens: createPgTokenStore(db),
  oauth: oauthStore,
  sessionSecret: config.SESSION_SECRET ?? "",
  sessionTtlSeconds: config.SESSION_TTL_DAYS * 86400,
});
const baseUrl = (config.BASE_URL ?? `http://${config.HOST}:${config.PORT}`).replace(/\/+$/, "");
const oauth = createOAuthService(oauthStore, auth, { resource: mcpResourceUrl(baseUrl) });

const invites = createInviteService({
  invites: createPgInviteStore(db),
  users,
  ttlMs: config.INVITE_TTL_DAYS * 86400_000,
});

const renderService = new RenderService(
  { plantuml: new PlantUmlRenderer(config.PLANTUML_URL) },
  {
    maxSourceBytes: config.RENDER_MAX_SOURCE_BYTES,
    timeoutMs: config.RENDER_TIMEOUT_MS,
    cacheSize: config.RENDER_CACHE_SIZE,
    themes: Object.fromEntries(THEMES.map((t) => [t.id, `!theme ${t.id}`])),
  },
);

// AUTH_MODE=none: one local user stands in for everyone, created on first start.
const localUser =
  config.AUTH_MODE === "none"
    ? await (async () => {
        const existing = await users.findByUsername("local");
        const row =
          existing ??
          (await users.create({
            username: "local",
            passwordHash: "!",
            role: "owner",
          }));
        return { id: row.id, username: row.username, role: row.role };
      })()
    : null;

const libraryStore = createPgLibraryStore(db);
const themeStore = createPgThemeStore(db);
const themes = createThemeService({ themes: themeStore, library: libraryStore });
const limits = limitsFromConfig(config);
const loginLimiter = createRateLimiter(5, 15 * 60_000);
const api = createApp({
  auth,
  oauth,
  invites,
  library: createLibraryService(libraryStore, limits, themeStore),
  themes,
  shares: createShareService({
    shares: createPgShareStore(db),
    library: libraryStore,
    limits,
    themes,
  }),
  localUser,
  secureCookie: config.COOKIE_SECURE,
  loginLimiter,
  // JSON escaping can inflate the source, so leave headroom over the source limit.
  render: {
    service: renderService,
    maxBodyBytes: config.RENDER_MAX_SOURCE_BYTES * 6 + 1024,
    rateLimiter: createRateLimiter(config.RENDER_RATE_PER_MINUTE, 60_000),
  },
});

// /mcp and the OAuth endpoints sit in front of the API; everything else falls through to it.
const withEndpoint = withMcp(
  withOAuth(api, auth, oauth, {
    baseUrl,
    secureCookies: config.COOKIE_SECURE,
    loginLimiter,
  }),
  { publicUrl: baseUrl, validate: createRenderValidator(renderService) },
);

serve({ fetch: withEndpoint.fetch, port: config.PORT, hostname: config.HOST }, (info) => {
  console.log(`API listening on http://${config.HOST}:${info.port} (auth ${config.AUTH_MODE})`);
});
