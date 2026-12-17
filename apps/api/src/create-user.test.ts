import { describe, expect, it } from "vitest";
import { createUser } from "./create-user";
import { verifyPassword } from "./services/auth";
import { createMemoryUserStore, UsernameTakenError } from "./store/users";

describe("createUser", () => {
  it("stores a hash, not the password", async () => {
    const store = createMemoryUserStore();
    const u = await createUser(store, "ada", "long enough pw");
    expect(u.passwordHash).not.toContain("long enough pw");
    expect(await verifyPassword("long enough pw", u.passwordHash)).toBe(true);
  });
  it("rejects a short password and a duplicate username", async () => {
    const store = createMemoryUserStore();
    await expect(createUser(store, "ada", "short")).rejects.toThrow(/8 characters/);
    await createUser(store, "ada", "long enough pw");
    await expect(createUser(store, "ada", "long enough pw")).rejects.toBeInstanceOf(
      UsernameTakenError,
    );
  });
});
