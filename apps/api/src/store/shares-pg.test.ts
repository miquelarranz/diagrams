import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, describe } from "vitest";
import { createDb } from "../db/client";
import { createPgLibraryStore } from "./library-pg";
import { shareStoreContract } from "./shares-contract";
import { createPgShareStore } from "./shares-pg";
import { createPgUserStore } from "./users";

const url = process.env.DATABASE_URL;

if (url) {
  const { db, close } = createDb(url);
  const users = createPgUserStore(db);
  const library = createPgLibraryStore(db);
  await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
  afterAll(close);
  shareStoreContract("postgres", async () => ({
    store: createPgShareStore(db),
    newUser: async () =>
      (await users.create({ username: `u-${crypto.randomUUID()}`, passwordHash: "!" })).id,
    newDiagram: async (userId) =>
      (
        await library.createDiagram(userId, {
          title: "d",
          source: "x",
          folderId: null,
          format: "plantuml",
          themeId: null,
        })
      ).id,
  }));
} else {
  describe.skip("ShareStore contract: postgres (DATABASE_URL not set)", () => {});
}
