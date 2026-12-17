import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db/client";
import { createAuthService } from "./services/auth";
import { createLibraryService } from "./services/library";
import { createPgLibraryStore } from "./store/library-pg";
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
const auth = createAuthService({
  users,
  sessionSecret: config.SESSION_SECRET ?? "",
  sessionTtlSeconds: config.SESSION_TTL_DAYS * 86400,
});

// AUTH_MODE=none: one local user stands in for everyone, created on first start.
const localUser =
  config.AUTH_MODE === "none"
    ? await (async () => {
        const existing = await users.findByUsername("local");
        const row = existing ?? (await users.create({ username: "local", passwordHash: "!" }));
        return { id: row.id, username: row.username };
      })()
    : null;

serve(
  {
    fetch: createApp({
      auth,
      library: createLibraryService(createPgLibraryStore(db)),
      localUser,
      secureCookie: config.COOKIE_SECURE,
    }).fetch,
    port: config.PORT,
    hostname: config.HOST,
  },
  (info) => {
    console.log(`API listening on http://${config.HOST}:${info.port} (auth ${config.AUTH_MODE})`);
  },
);
