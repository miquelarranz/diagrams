import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, describe } from "vitest";
import { createDb } from "../db/client";
import { themeStoreContract } from "./themes-contract";
import { createPgThemeStore } from "./themes-pg";
import { createPgUserStore } from "./users";

const url = process.env.DATABASE_URL;

if (url) {
  const { db, close } = createDb(url);
  const users = createPgUserStore(db);
  await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
  afterAll(close);
  themeStoreContract("postgres", async () => ({
    store: createPgThemeStore(db),
    newUser: async () =>
      (await users.create({ username: `u-${crypto.randomUUID()}`, passwordHash: "!" })).id,
  }));
} else {
  describe.skip("ThemeStore contract: postgres (DATABASE_URL not set)", () => {});
}
