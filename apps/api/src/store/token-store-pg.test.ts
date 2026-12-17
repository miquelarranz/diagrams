import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../db/client";
import { PgOAuthStore } from "./oauth-store-pg";
import { createPgTokenStore } from "./token-store-pg";
import { createPgUserStore } from "./users";

const url = process.env.DATABASE_URL;

// Needs Postgres (CI and `pnpm dev` provide it); without DATABASE_URL these skip.
if (url) {
  const { db, close } = createDb(url);
  await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
  afterAll(close);
  const users = createPgUserStore(db);
  const newUser = async () =>
    (await users.create({ username: `u-${crypto.randomUUID()}`, passwordHash: "!" })).id;

  describe("token store: postgres", () => {
    it("finds only live tokens and scopes list and revoke to the owner", async () => {
      const store = createPgTokenStore(db);
      const [a, b] = [await newUser(), await newUser()];
      const hash = `h-${crypto.randomUUID()}`;
      const made = await store.create(a, { id: crypto.randomUUID(), name: "t", tokenHash: hash });
      expect(await store.findActive(hash)).toEqual({ id: made.id, userId: a });
      expect(await store.list(b)).toEqual([]);
      expect(await store.revoke(b, made.id)).toBe(false);
      expect(await store.revoke(a, made.id)).toBe(true);
      expect(await store.findActive(hash)).toBeNull();
      expect((await store.list(a))[0]?.revokedAt).not.toBeNull();
    });

    it("touches last-used at most once a minute", async () => {
      const store = createPgTokenStore(db);
      const a = await newUser();
      const t = await store.create(a, {
        id: crypto.randomUUID(),
        name: "t",
        tokenHash: `h-${crypto.randomUUID()}`,
      });
      const at = new Date();
      await store.touch(t.id, at);
      await store.touch(t.id, new Date(at.getTime() + 1000));
      expect((await store.list(a))[0]?.lastUsedAt).toBe(at.toISOString());
    });
  });

  describe("oauth store: postgres", () => {
    it("runs the code, token, refresh and revoke lifecycle", async () => {
      const store = new PgOAuthStore(db);
      const user = await newUser();
      const client = {
        id: crypto.randomUUID(),
        name: "Claude",
        redirectUris: ["https://x.test/cb"],
      };
      await store.createClient(client);
      expect(await store.findClient(client.id)).toEqual(client);

      const grantId = crypto.randomUUID();
      const code = {
        grantId,
        clientId: client.id,
        userId: user,
        redirectUri: "https://x.test/cb",
        codeChallenge: "c",
        expiresAt: new Date(Date.now() + 60_000),
      };
      const codeHash = `c-${crypto.randomUUID()}`;
      await store.createCode(codeHash, code);
      expect((await store.consumeCode(codeHash))?.replay).toBe(false);
      expect((await store.consumeCode(codeHash))?.replay).toBe(true);

      const now = new Date();
      const accessHash = `a-${crypto.randomUUID()}`;
      const refreshHash = `r-${crypto.randomUUID()}`;
      await store.createTokens({
        id: crypto.randomUUID(),
        grantId,
        clientId: client.id,
        userId: user,
        accessHash,
        accessExpiresAt: new Date(now.getTime() + 3_600_000),
        refreshHash,
        refreshExpiresAt: new Date(now.getTime() + 86_400_000),
      });
      expect(await store.findAccess(accessHash, now)).toEqual({ userId: user });
      expect((await store.listGrants(user, now))[0]?.clientName).toBe("Claude");
      expect(await store.takeRefresh(refreshHash, client.id, now)).toMatchObject({ status: "ok" });
      expect(await store.takeRefresh(refreshHash, client.id, now)).toMatchObject({
        status: "reused",
      });

      expect(await store.revokeUserGrant(await newUser(), grantId)).toBe(false);
      expect(await store.revokeUserGrant(user, grantId)).toBe(true);
      expect(await store.findAccess(accessHash, now)).toBeNull();
    });
  });
} else {
  describe.skip("token and oauth stores: postgres (DATABASE_URL not set)", () => {
    it("skipped", () => expect(true).toBe(true));
  });
}
