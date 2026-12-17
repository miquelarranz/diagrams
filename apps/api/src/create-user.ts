import { createDb } from "./db/client";
import { hashPassword } from "./services/auth";
import type { UserStore } from "./store/users";
import { createPgUserStore, UsernameTakenError } from "./store/users";

export async function createUser(store: UserStore, username: string, password: string) {
  if (!username.trim()) throw new Error("username is required");
  if (password.length < 8) throw new Error("password must be at least 8 characters");
  // The CLI makes owners; members join through invites.
  return store.create({
    username: username.trim(),
    passwordHash: await hashPassword(password),
    role: "owner",
  });
}

/** Usage: `pnpm --filter @diagrams/api create-user <username>` with the password in CREATE_USER_PASSWORD or prompted. */
async function main() {
  const username = process.argv[2];
  const password = process.env.CREATE_USER_PASSWORD ?? (await prompt("Password: "));
  const url = process.env.DATABASE_URL;
  if (!username || !url) {
    console.error(
      "usage: DATABASE_URL=... create-user <username>  (password via CREATE_USER_PASSWORD or prompt)",
    );
    process.exit(1);
  }
  const { db, close } = createDb(url);
  try {
    const user = await createUser(createPgUserStore(db), username, password);
    console.log(`created user ${user.username} (${user.id})`);
  } catch (err) {
    console.error(
      err instanceof UsernameTakenError ? err.message : `failed: ${(err as Error).message}`,
    );
    process.exitCode = 1;
  } finally {
    await close();
  }
}

async function prompt(label: string): Promise<string> {
  const { createInterface } = await import("node:readline/promises");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(label);
  } finally {
    rl.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
