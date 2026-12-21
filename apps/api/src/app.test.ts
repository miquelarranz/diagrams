import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createAuthService, hashPassword } from "./services/auth";
import { createLibraryService } from "./services/library";
import { createOAuthService } from "./services/oauth";
import { createMemoryLibraryStore } from "./store/library-memory";
import { MemoryOAuthStore } from "./store/oauth-store-memory";
import { createMemoryTokenStore } from "./store/token-store-memory";
import { createMemoryUserStore } from "./store/users";

async function setup(opts: { localUser?: boolean; limit?: number; local?: boolean } = {}) {
  const users = createMemoryUserStore();
  await users.create({ username: "ada", passwordHash: await hashPassword("correct horse") });
  const oauthStore = new MemoryOAuthStore();
  const auth = createAuthService({
    users,
    tokens: createMemoryTokenStore(),
    oauth: oauthStore,
    sessionSecret: "s".repeat(32),
    sessionTtlSeconds: 3600,
  });
  const app = createApp({
    auth,
    oauth: createOAuthService(oauthStore, auth, { resource: "http://localhost/mcp" }),
    library: createLibraryService(createMemoryLibraryStore()),
    localUser: opts.localUser ? { id: "local", username: "local" } : null,
    loginFailureLimit: opts.limit,
    local: opts.local,
  });
  const login = (username: string, password: string, ip = "1.1.1.1") =>
    app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": ip },
      body: JSON.stringify({ username, password }),
    });
  return { app, login, auth };
}

const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

describe("GET /health", () => {
  it("returns 200 ok without a session", async () => {
    const { app } = await setup();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("GET /health in local mode", () => {
  it("reports mode local", async () => {
    const { app } = await setup({ local: true });
    const res = await app.request("/health");
    expect(await res.json()).toEqual({ status: "ok", mode: "local" });
  });
});

describe("login", () => {
  it("sets an HttpOnly signed cookie that opens /auth/me", async () => {
    const { app, login } = await setup();
    const res = await login("ada", "correct horse");
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    const me = await app.request("/auth/me", { headers: { cookie: cookieOf(res) } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ username: "ada" });
  });

  it("returns the same 401 for a wrong password and an unknown user", async () => {
    const { login } = await setup();
    const a = await login("ada", "nope");
    const b = await login("ghost", "nope");
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual(await b.json());
    expect(a.headers.get("set-cookie")).toBeNull();
  });

  it("rejects a malformed body with 400", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/login", { method: "POST", body: "{" });
    expect(res.status).toBe(400);
  });

  it("answers 429 after repeated failures from one source, not for others", async () => {
    const { login } = await setup({ limit: 3 });
    for (let i = 0; i < 3; i++) expect((await login("ada", "bad")).status).toBe(401);
    const blocked = await login("ada", "correct horse");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    expect((await login("ada", "correct horse", "2.2.2.2")).status).toBe(200);
  });
});

describe("session guard", () => {
  it("401s every route except health and login without a session", async () => {
    const { app } = await setup();
    for (const [method, path] of [
      ["GET", "/auth/me"],
      ["POST", "/auth/logout"],
      ["GET", "/anything"],
      ["POST", "/auth/signup"],
      ["POST", "/signup"],
    ] as const) {
      expect((await app.request(path, { method })).status, `${method} ${path}`).toBe(401);
    }
  });

  it("rejects a forged cookie", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/me", { headers: { cookie: "diagrams_session=abc.def" } });
    expect(res.status).toBe(401);
  });

  it("rejects an expired session", async () => {
    const users = createMemoryUserStore();
    const u = await users.create({ username: "a", passwordHash: "x" });
    let t = 0;
    const auth = createAuthService({
      users,
      sessionSecret: "s".repeat(32),
      sessionTtlSeconds: 10,
      now: () => t,
    });
    const session = auth.createSession({ id: u.id, username: "a" });
    expect(await auth.verifySession(session)).not.toBeNull();
    t = 11_000;
    expect(await auth.verifySession(session)).toBeNull();
  });

  it("logout clears the cookie", async () => {
    const { app, login } = await setup();
    const cookie = cookieOf(await login("ada", "correct horse"));
    const res = await app.request("/auth/logout", { method: "POST", headers: { cookie } });
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/diagrams_session=;/);
  });
});

describe("AUTH_MODE=none", () => {
  it("serves requests without a session as the local user", async () => {
    const { app } = await setup({ localUser: true });
    const res = await app.request("/auth/me");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "local", username: "local" });
  });
});

describe("removed invite routes", () => {
  it("answer 404 whether or not the caller is signed in", async () => {
    const { app } = await setup({ localUser: true });
    for (const [method, path] of [
      ["GET", "/invites"],
      ["POST", "/invites"],
      ["GET", "/auth/invites/abc"],
      ["POST", "/auth/invites/abc/accept"],
    ] as const) {
      expect((await app.request(path, { method })).status, `${method} ${path}`).toBe(404);
    }
  });
});
