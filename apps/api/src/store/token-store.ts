import type { AccessToken } from "@diagrams/shared";

/** `lastUsedAt` is written at most this often per token. */
export const TOUCH_INTERVAL_MS = 60_000;

export interface NewAccessToken {
  id: string;
  name: string;
  tokenHash: string;
}

export interface TokenStore {
  create(userId: string, token: NewAccessToken): Promise<AccessToken>;
  /** The user's tokens, newest first, revoked ones included. Scoped to that user. */
  list(userId: string): Promise<AccessToken[]>;
  /** Marks the token revoked. Idempotent. False when the user has no such token. */
  revoke(userId: string, id: string): Promise<boolean>;
  /** The token id and owner when a token with this hash exists and is not revoked. */
  findActive(tokenHash: string): Promise<{ id: string; userId: string } | null>;
  /** Records a use at `at`, only when the last recorded use is null or over a minute older. */
  touch(id: string, at: Date): Promise<void>;
}
