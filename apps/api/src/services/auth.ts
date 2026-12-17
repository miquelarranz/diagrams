import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { User } from "@diagrams/shared";
import type { UserStore } from "../store/users";

const KEY_LEN = 64;
const COST = { N: 16384, r: 8, p: 1 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, KEY_LEN, COST, (err, key) => (err ? reject(err) : resolve(key))),
  );

/** `scrypt$<salt>$<hash>`, both base64url. The password itself is never kept. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash, ...rest] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash || rest.length > 0) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export interface AuthService {
  /** The user for a correct username and password, otherwise null (same result for both failures). */
  login(username: string, password: string): Promise<User | null>;
  createSession(user: User): string;
  /** The user behind a session cookie value, or null when forged, expired or the user is gone. */
  verifySession(value: string): Promise<User | null>;
  readonly sessionTtlSeconds: number;
}

export function createAuthService(options: {
  users: UserStore;
  sessionSecret: string;
  sessionTtlSeconds: number;
  now?: () => number;
}): AuthService {
  const now = options.now ?? Date.now;
  const sign = (payload: string) =>
    createHmac("sha256", options.sessionSecret).update(payload).digest("base64url");
  // Checked when the user is unknown, so both failures cost the same time.
  const dummyHash = hashPassword("not-a-real-password");

  return {
    sessionTtlSeconds: options.sessionTtlSeconds,

    async login(username, password) {
      const record = await options.users.findByUsername(username);
      const ok = await verifyPassword(password, record?.passwordHash ?? (await dummyHash));
      return record && ok ? { id: record.id, username: record.username, role: record.role } : null;
    },

    createSession(user) {
      const exp = Math.floor(now() / 1000) + options.sessionTtlSeconds;
      const payload = Buffer.from(JSON.stringify({ uid: user.id, exp })).toString("base64url");
      return `${payload}.${sign(payload)}`;
    },

    async verifySession(value) {
      const [payload, signature, ...rest] = value.split(".");
      if (!payload || !signature || rest.length > 0) return null;
      if (!safeEqual(signature, sign(payload))) return null;
      let uid: string;
      try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
          uid?: unknown;
          exp?: unknown;
        };
        if (typeof data.uid !== "string" || typeof data.exp !== "number") return null;
        if (data.exp * 1000 <= now()) return null;
        uid = data.uid;
      } catch {
        return null;
      }
      const record = await options.users.findById(uid);
      return record ? { id: record.id, username: record.username, role: record.role } : null;
    },
  };
}
