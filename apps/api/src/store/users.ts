import type { Role } from "@diagrams/shared";
import { eq } from "drizzle-orm";
import type { createDb } from "../db/client";
import { users } from "../db/schema";

export interface UserRecord {
  id: string;
  username: string;
  passwordHash: string;
  role: Role;
}

export interface UserStore {
  findByUsername(username: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  /** Throws `UsernameTakenError` when the username exists. */
  create(user: {
    username: string;
    passwordHash: string;
    role?: Role;
    id?: string;
  }): Promise<UserRecord>;
}

export class UsernameTakenError extends Error {
  constructor(username: string) {
    super(`username "${username}" is already taken`);
  }
}

const UNIQUE_VIOLATION = "23505";

export function createPgUserStore(db: ReturnType<typeof createDb>["db"]): UserStore {
  const first = async (rows: Promise<UserRecord[]>) => (await rows)[0] ?? null;
  const cols = {
    id: users.id,
    username: users.username,
    passwordHash: users.passwordHash,
    role: users.role,
  };
  return {
    findByUsername: (username) =>
      first(db.select(cols).from(users).where(eq(users.username, username)).limit(1)),
    findById: (id) => first(db.select(cols).from(users).where(eq(users.id, id)).limit(1)),
    async create(user) {
      try {
        const [row] = await db
          .insert(users)
          .values({ ...user, role: user.role ?? "member" })
          .returning(cols);
        if (!row) throw new Error("insert returned no row");
        return row;
      } catch (err) {
        const code = err as { code?: string; cause?: { code?: string } };
        if (code.code === UNIQUE_VIOLATION || code.cause?.code === UNIQUE_VIOLATION) {
          throw new UsernameTakenError(user.username);
        }
        throw err;
      }
    },
  };
}

/** In-memory store for tests. */
export function createMemoryUserStore(): UserStore {
  const byId = new Map<string, UserRecord>();
  return {
    async findByUsername(username) {
      return [...byId.values()].find((u) => u.username === username) ?? null;
    },
    async findById(id) {
      return byId.get(id) ?? null;
    },
    async create(user) {
      if ([...byId.values()].some((u) => u.username === user.username)) {
        throw new UsernameTakenError(user.username);
      }
      const record = { ...user, id: user.id ?? crypto.randomUUID(), role: user.role ?? "member" };
      byId.set(record.id, record);
      return record;
    },
  };
}
