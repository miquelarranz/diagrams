import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createAuthService } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createMemoryInviteStore } from "./store/invites";
import { createMemoryLibraryStore } from "./store/library-memory";
import { createMemoryUserStore } from "./store/users";

function build(webDist?: string) {
  const users = createMemoryUserStore();
  return createApp({
    webDist,
    auth: createAuthService({ users, sessionSecret: "s".repeat(32), sessionTtlSeconds: 3600 }),
    library: createLibraryService(createMemoryLibraryStore()),
    invites: createInviteService({ invites: createMemoryInviteStore(), users, ttlMs: 60_000 }),
  });
}

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "web-"));
  writeFileSync(join(dir, "index.html"), "<html>app</html>");
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "assets", "a.js"), "console.log(1)");
});

describe("web app served by the API", () => {
  it("serves index.html at the root and for client-side routes", async () => {
    const app = build(dir);
    for (const path of ["/", "/diagrams/42"]) {
      const res = await app.request(path, { headers: { accept: "text/html" } });
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("app");
    }
  });

  it("serves built assets", async () => {
    const res = await build(dir).request("/assets/a.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("console.log");
  });

  it("serves the app shell without a session, while API routes still need one", async () => {
    const app = build(dir);
    expect((await app.request("/", { headers: { accept: "text/html" } })).status).toBe(200);
    expect(
      (await app.request("/library/folders", { headers: { accept: "application/json" } })).status,
    ).toBe(401);
  });

  it("keeps /health as JSON", async () => {
    const res = await build(dir).request("/health");
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("does not serve index.html for missing files or non-GET requests", async () => {
    const app = build(dir);
    expect((await app.request("/assets/missing.js")).status).toBe(404);
    expect((await app.request("/nope", { method: "POST" })).status).toBe(401);
  });

  it("lets API routes through: JSON clients never get the app shell", async () => {
    const app = build(dir);
    const res = await app.request("/api-thing", { headers: { accept: "application/json" } });
    expect(res.status).toBe(401);
  });

  it("serves nothing when WEB_DIST is unset", async () => {
    expect((await build().request("/", { headers: { accept: "text/html" } })).status).toBe(401);
  });
});
