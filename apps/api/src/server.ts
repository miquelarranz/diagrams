import { mkdir } from "node:fs/promises";
import type { User } from "@diagrams/shared";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { type Config, loadConfig } from "./config";
import { createDb } from "./db/client";
import { PlantUmlRenderer } from "./render/plantuml-renderer";
import { RenderService } from "./render/render-service";
import { createAuthService } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createShareService } from "./services/shares";
import { createThemeService } from "./services/themes";
import { createMemoryInviteStore, createPgInviteStore, type InviteStore } from "./store/invites";
import type { LibraryStore } from "./store/library";
import { createFsLibraryStore } from "./store/library-fs";
import { createPgLibraryStore } from "./store/library-pg";
import type { ShareStore } from "./store/shares";
import { createPgShareStore } from "./store/shares-pg";
import type { ThemeStore } from "./store/themes";
import { createFsThemeStore } from "./store/themes-fs";
import { createPgThemeStore } from "./store/themes-pg";
import { createMemoryUserStore, createPgUserStore, type UserStore } from "./store/users";

/** The one user of local mode; its data is the data folder itself. */
const LOCAL_USER_ID = "local";

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const renderService = new RenderService(
  { plantuml: new PlantUmlRenderer(config.PLANTUML_URL) },
  {
    maxSourceBytes: config.RENDER_MAX_SOURCE_BYTES,
    timeoutMs: config.RENDER_TIMEOUT_MS,
    cacheSize: config.RENDER_CACHE_SIZE,
  },
);

/** Everything that depends on where data lives: Postgres, or a local folder with no database. */
interface Backend {
  users: UserStore;
  invites: InviteStore;
  libraryStore: LibraryStore;
  themeStore: ThemeStore;
  shares?: ShareStore;
  localUser: User | null;
}

async function createBackend(cfg: Config): Promise<Backend> {
  if (cfg.STORAGE === "filesystem") {
    const dataDir = cfg.DATA_DIR ?? "";
    await mkdir(dataDir, { recursive: true });
    const localUser: User = { id: LOCAL_USER_ID, username: "local", role: "owner" };
    const libraryStore = createFsLibraryStore(dataDir, LOCAL_USER_ID);
    const themeStore = createFsThemeStore(dataDir, LOCAL_USER_ID);
    return {
      // No accounts in local mode: auth never looks anything up, the local user stands in for all.
      users: createMemoryUserStore(),
      invites: createMemoryInviteStore(),
      libraryStore,
      themeStore,
      localUser,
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
    libraryStore: createPgLibraryStore(db),
    themeStore: createPgThemeStore(db),
    shares: createPgShareStore(db),
    localUser,
  };
}

const backend = await createBackend(config);
const users = backend.users;
const auth = createAuthService({
  users,
  sessionSecret: config.SESSION_SECRET ?? "",
  sessionTtlSeconds: config.SESSION_TTL_DAYS * 86400,
});
const invites = createInviteService({
  invites: backend.invites,
  users,
  ttlMs: config.INVITE_TTL_DAYS * 86400_000,
});
const { libraryStore, themeStore } = backend;
const themes = createThemeService({ themes: themeStore, library: libraryStore });

serve(
  {
    fetch: createApp({
      auth,
      invites,
      library: createLibraryService(libraryStore, themeStore),
      themes,
      shares:
        backend.shares &&
        createShareService({ shares: backend.shares, library: libraryStore, themes }),
      localUser: backend.localUser,
      secureCookie: config.COOKIE_SECURE,
      // JSON escaping can inflate the source, so leave headroom over the source limit.
      render: { service: renderService, maxBodyBytes: config.RENDER_MAX_SOURCE_BYTES * 6 + 1024 },
    }).fetch,
    port: config.PORT,
    hostname: config.HOST,
  },
  (info) => {
    console.log(
      `API listening on http://${config.HOST}:${info.port} (auth ${config.AUTH_MODE}, storage ${config.STORAGE})`,
    );
  },
);
