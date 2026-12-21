import { mkdir } from "node:fs/promises";
import { THEMES, type User } from "@diagrams/shared";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { type Config, limitsFromConfig, loadConfig } from "./config";
import { createDb } from "./db/client";
import { createEventBus } from "./events";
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
import { createTemplateService } from "./services/templates";
import { createThemeService } from "./services/themes";
import { createMemoryInviteStore, createPgInviteStore, type InviteStore } from "./store/invites";
import type { LibraryStore } from "./store/library";
import { createFsLibraryStore } from "./store/library-fs";
import { createPgLibraryStore } from "./store/library-pg";
import type { OAuthStore } from "./store/oauth-store";
import { MemoryOAuthStore } from "./store/oauth-store-memory";
import { PgOAuthStore } from "./store/oauth-store-pg";
import type { ShareStore } from "./store/shares";
import { createPgShareStore } from "./store/shares-pg";
import type { TemplateStore } from "./store/templates";
import { createFsTemplateStore } from "./store/templates-fs";
import { createPgTemplateStore } from "./store/templates-pg";
import type { ThemeStore } from "./store/themes";
import { createFsThemeStore } from "./store/themes-fs";
import { createPgThemeStore } from "./store/themes-pg";
import type { TokenStore } from "./store/token-store";
import { createMemoryTokenStore } from "./store/token-store-memory";
import { createPgTokenStore } from "./store/token-store-pg";
import { createMemoryUserStore, createPgUserStore, type UserStore } from "./store/users";
import { watchDataDir } from "./watcher";
import { withWeb } from "./web-endpoint";

/** The one user of local mode; its data is the data folder itself. */
const LOCAL_USER_ID = "local";

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

/** Everything that depends on where data lives: Postgres, or a local folder with no database. */
interface Backend {
  users: UserStore;
  invites: InviteStore;
  tokens: TokenStore;
  oauthStore: OAuthStore;
  libraryStore: LibraryStore;
  themeStore: ThemeStore;
  templateStore: TemplateStore;
  shares?: ShareStore;
  localUser: User | null;
}

async function createBackend(cfg: Config): Promise<Backend> {
  if (cfg.STORAGE === "filesystem") {
    const dataDir = cfg.DATA_DIR ?? "";
    await mkdir(dataDir, { recursive: true });
    return {
      // No accounts in local mode: auth never looks anything up, the local user stands in for all.
      users: createMemoryUserStore(),
      invites: createMemoryInviteStore(),
      tokens: createMemoryTokenStore(),
      oauthStore: new MemoryOAuthStore(),
      libraryStore: createFsLibraryStore(dataDir, LOCAL_USER_ID),
      themeStore: createFsThemeStore(dataDir, LOCAL_USER_ID),
      templateStore: createFsTemplateStore(dataDir, LOCAL_USER_ID),
      localUser: { id: LOCAL_USER_ID, username: "local", role: "owner" },
    };
  }

  const { db } = createDb(cfg.DATABASE_URL ?? "");
  const users = createPgUserStore(db);
  // AUTH_MODE=none: one local user stands in for everyone, created on first start.
  const localUser =
    cfg.AUTH_MODE === "none"
      ? await (async () => {
          const existing = await users.findByUsername("local");
          const row =
            existing ??
            (await users.create({ username: "local", passwordHash: "!", role: "owner" }));
          return { id: row.id, username: row.username, role: row.role };
        })()
      : null;
  return {
    users,
    invites: createPgInviteStore(db),
    tokens: createPgTokenStore(db),
    oauthStore: new PgOAuthStore(db),
    libraryStore: createPgLibraryStore(db),
    themeStore: createPgThemeStore(db),
    templateStore: createPgTemplateStore(db),
    shares: createPgShareStore(db),
    localUser,
  };
}

const backend = await createBackend(config);
const { users, oauthStore, libraryStore, themeStore } = backend;
const auth = createAuthService({
  users,
  tokens: backend.tokens,
  oauth: oauthStore,
  sessionSecret: config.SESSION_SECRET ?? "",
  sessionTtlSeconds: config.SESSION_TTL_DAYS * 86400,
});
const baseUrl = (config.BASE_URL ?? `http://${config.HOST}:${config.PORT}`).replace(/\/+$/, "");
const oauth = createOAuthService(oauthStore, auth, { resource: mcpResourceUrl(baseUrl) });

const invites = createInviteService({
  invites: backend.invites,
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

const themes = createThemeService({ themes: themeStore, library: libraryStore });
const events = createEventBus();
// Local mode: files changed outside the app (an editor, git, an agent) reach open browsers.
if (config.STORAGE === "filesystem" && backend.localUser) {
  await watchDataDir({
    root: config.DATA_DIR ?? "",
    store: libraryStore,
    userId: backend.localUser.id,
    bus: events,
  });
}
const limits = limitsFromConfig(config);
const loginLimiter = createRateLimiter(5, 15 * 60_000);
const api = createApp({
  auth,
  oauth,
  invites,
  library: createLibraryService(libraryStore, limits, themeStore, events),
  events,
  themes,
  templates: createTemplateService({ templates: backend.templateStore }),
  shares:
    backend.shares &&
    createShareService({ shares: backend.shares, library: libraryStore, limits, themes }),
  localUser: backend.localUser,
  local: config.STORAGE === "filesystem",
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
  {
    publicUrl: baseUrl,
    validate: createRenderValidator(renderService),
    anonymous: config.STORAGE === "filesystem",
  },
);

const root = config.WEB_DIR ? withWeb(withEndpoint, config.WEB_DIR) : withEndpoint;

serve({ fetch: root.fetch, port: config.PORT, hostname: config.HOST }, (info) => {
  console.log(
    `API listening on http://${config.HOST}:${info.port} (auth ${config.AUTH_MODE}, storage ${config.STORAGE})`,
  );
});
