import { createMiddleware } from "hono/factory";
import { error } from "./handlers/errors";
import type { AuthEnv } from "./handlers/require-auth";

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export interface RateLimiter {
  /** Says whether `key` is over the limit, without counting. */
  peek(key: string): RateLimitResult;
  /** Counts one hit for `key`. */
  hit(key: string): void;
  /** Forgets `key`. */
  reset(key: string): void;
}

/** Fixed-window counter per key, in memory. A restart only resets the counters. A limit of 0 or less never limits. */
export function createRateLimiter(
  limit: number,
  windowMs: number,
  now: () => number = Date.now,
): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    peek(key) {
      if (limit <= 0) return { ok: true };
      const t = now();
      const w = windows.get(key);
      if (!w || t - w.start >= windowMs || w.count < limit) return { ok: true };
      return {
        ok: false,
        retryAfterSeconds: Math.max(1, Math.ceil((w.start + windowMs - t) / 1000)),
      };
    },
    hit(key) {
      const t = now();
      if (windows.size > 10_000) {
        for (const [k, w] of windows) if (t - w.start >= windowMs) windows.delete(k);
      }
      const w = windows.get(key);
      if (!w || t - w.start >= windowMs) windows.set(key, { start: t, count: 1 });
      else w.count += 1;
    },
    reset: (key) => void windows.delete(key),
  };
}

/**
 * The caller's address from the reverse proxy's `x-real-ip` header. `X-Forwarded-For` is never
 * read (a client can send it); without the header every caller shares one bucket.
 */
export const clientKey = (request: Request) => request.headers.get("x-real-ip") ?? "unknown";

/** Hono middleware: 429 with `Retry-After` once a client has used its window. Every request counts. */
export const rateLimit = (limiter: RateLimiter) =>
  createMiddleware(async (c, next) => {
    const key = clientKey(c.req.raw);
    const state = limiter.peek(key);
    if (!state.ok) {
      return c.json(error("rate_limited", "too many requests, slow down"), 429, {
        "retry-after": String(state.retryAfterSeconds),
      });
    }
    limiter.hit(key);
    return next();
  });

/**
 * Per-user rate limit for routes behind the session guard: counts every request against the
 * signed-in user's own bucket, so one user's traffic never affects another. Answers 429 with
 * `Retry-After` once the user is over the limit.
 */
export const rateLimitByUser = (limiter: RateLimiter, what = "requests") =>
  createMiddleware<AuthEnv>(async (c, next) => {
    const key = `user:${c.get("user").id}`;
    const r = limiter.peek(key);
    if (!r.ok) {
      return c.json(
        error("rate_limited", `too many ${what}, retry in ${r.retryAfterSeconds}s`),
        429,
        { "retry-after": String(r.retryAfterSeconds) },
      );
    }
    limiter.hit(key);
    return next();
  });
