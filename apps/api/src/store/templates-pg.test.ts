import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, describe } from "vitest";
import { createDb } from "../db/client";
import { templateStoreContract } from "./templates-contract";
import { createPgTemplateStore } from "./templates-pg";
import { createPgUserStore } from "./users";

const url = process.env.DATABASE_URL;

if (url) {
  const { db, close } = createDb(url);
  const users = createPgUserStore(db);
  await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
  afterAll(close);
  templateStoreContract("postgres", async () => ({
    store: createPgTemplateStore(db),
    newUser: async () =>
      (await users.create({ username: `u-${crypto.randomUUID()}`, passwordHash: "!" })).id,
  }));
} else {
  describe.skip("TemplateStore contract: postgres (DATABASE_URL not set)", () => {});
}
