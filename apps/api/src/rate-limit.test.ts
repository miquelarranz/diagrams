import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rate-limit";

const use = (check: ReturnType<typeof createRateLimiter>, key: string) => {
  const r = check.peek(key);
  if (r.ok) check.hit(key);
  return r;
};

describe("createRateLimiter", () => {
  it("limits per key and resets after the window", () => {
    let t = 0;
    const check = createRateLimiter(2, 60_000, () => t);
    expect(use(check, "a").ok).toBe(true);
    expect(use(check, "a").ok).toBe(true);
    expect(use(check, "a")).toEqual({ ok: false, retryAfterSeconds: 60 });
    expect(use(check, "b").ok).toBe(true);
    t = 30_000;
    expect(use(check, "a")).toEqual({ ok: false, retryAfterSeconds: 30 });
    t = 60_000;
    expect(use(check, "a").ok).toBe(true);
  });
  it("never limits at 0", () => {
    const check = createRateLimiter(0, 1000);
    for (let i = 0; i < 5; i++) expect(use(check, "a").ok).toBe(true);
  });
});
