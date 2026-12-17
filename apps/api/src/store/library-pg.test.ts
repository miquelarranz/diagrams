import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, describe } from "vitest";
import { createDb } from "../db/client";
import { libraryStoreContract } from "./library-contract";
import { createPgLibraryStore } from "./library-pg";
import { createPgUserStore } from "./users";

const url = process.env.DATABASE_URL;

// Integration tests need Postgres (CI and `pnpm dev` provide it); without DATABASE_URL they skip.
if (url) {
  const { db, close } = createDb(url);
  const users = createPgUserStore(db);
  await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
  afterAll(close);
  libraryStoreContract("postgres", async () => ({
    store: createPgLibraryStore(db),
    newUser: async () =>
      (await users.create({ username: `u-${crypto.randomUUID()}`, passwordHash: "!" })).id,
  }));
} else {
  describe.skip("LibraryStore contract: postgres (DATABASE_URL not set)", () => {});
}
