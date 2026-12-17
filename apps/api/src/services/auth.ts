import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { AccessToken, CreatedAccessToken, User } from "@diagrams/shared";
import type { OAuthStore } from "../store/oauth-store";
import type { TokenStore } from "../store/token-store";
import type { UserStore } from "../store/users";

export const TOKEN_PREFIX = "dg_";
/** OAuth access and refresh tokens (MCP connectors). Both start with `dg_` so `/mcp` accepts them. */
export const OAUTH_ACCESS_PREFIX = "dg_oa_";
export const OAUTH_REFRESH_PREFIX = "dg_or_";

/** What a credential may do: `full` (a session) or `mcp` (a token: only the calls the MCP tools make). */
export type AuthScope = "full" | "mcp";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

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

export const safeEqual = (a: string, b: string) => {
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
  createToken(userId: string, name: string): Promise<CreatedAccessToken>;
  listTokens(userId: string): Promise<AccessToken[]>;
  /** False when the user has no such token. Revoking twice is fine. */
  revokeToken(userId: string, id: string): Promise<boolean>;
  /** The owner of a live personal access token or OAuth access token; null for anything else. */
  verifyToken(token: string): Promise<User | null>;
  /** The user with this id, or null when gone. */
  userById(id: string): Promise<User | null>;
  /** Signed, expiring value for a form field (not a session). */
  signBlob(data: string, ttlSeconds: number): string;
  /** The data of a value from `signBlob`, or null when tampered or expired. */
  openBlob(value: string): string | null;
}

export function createAuthService(options: {
  users: UserStore;
  sessionSecret: string;
  sessionTtlSeconds: number;
  tokens?: TokenStore;
  oauth?: Pick<OAuthStore, "findAccess">;
  now?: () => number;
}): AuthService {
  const now = options.now ?? Date.now;
  const sign = (payload: string) =>
    createHmac("sha256", options.sessionSecret).update(payload).digest("base64url");
  // Checked when the user is unknown, so both failures cost the same time.
  const dummyHash = hashPassword("not-a-real-password");

  const toUser = (r: { id: string; username: string; role: User["role"] } | null) =>
    r ? { id: r.id, username: r.username, role: r.role } : null;

  return {
    sessionTtlSeconds: options.sessionTtlSeconds,

    async userById(id) {
      return toUser(await options.users.findById(id));
    },

    signBlob(data, ttlSeconds) {
      const payload = Buffer.from(
        JSON.stringify({ d: data, exp: Math.floor(now() / 1000) + ttlSeconds }),
      ).toString("base64url");
      // The prefix keeps a blob from ever verifying as a session signature.
      return `${payload}.${sign(`blob.${payload}`)}`;
    },

    openBlob(value) {
      const [payload, signature, ...rest] = value.split(".");
      if (!payload || !signature || rest.length > 0) return null;
      if (!safeEqual(signature, sign(`blob.${payload}`))) return null;
      try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
          d?: unknown;
          exp?: unknown;
        };
        if (typeof data.d !== "string" || typeof data.exp !== "number") return null;
        return data.exp * 1000 > now() ? data.d : null;
      } catch {
        return null;
      }
    },

    async createToken(userId, name) {
      if (!options.tokens) throw new Error("tokens are not configured");
      const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
      const record = await options.tokens.create(userId, {
        id: crypto.randomUUID(),
        name,
        tokenHash: hashToken(token),
      });
      return { ...record, token };
    },
    async listTokens(userId) {
      return options.tokens ? options.tokens.list(userId) : [];
    },
    async revokeToken(userId, id) {
      return options.tokens ? options.tokens.revoke(userId, id) : false;
    },

    async verifyToken(token) {
      if (!token.startsWith(TOKEN_PREFIX)) return null;
      if (token.startsWith(OAUTH_ACCESS_PREFIX)) {
        const found = options.oauth
          ? await options.oauth.findAccess(hashToken(token), new Date(now()))
          : null;
        return found ? toUser(await options.users.findById(found.userId)) : null;
      }
      if (!options.tokens) return null;
      const found = await options.tokens.findActive(hashToken(token));
      const user = found ? toUser(await options.users.findById(found.userId)) : null;
      if (!found || !user) return null;
      // Last-used is a nicety: a failed write must not turn a valid token into a 401.
      await options.tokens.touch(found.id, new Date(now())).catch(() => {});
      return user;
    },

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
