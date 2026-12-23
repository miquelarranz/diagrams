import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { createRateLimiter } from "../rate-limit";
import { createAuthService } from "../services/auth";
import { createLibraryService } from "../services/library";
import { createMemoryLibraryStore } from "../store/library-memory";
import { createMemoryUserStore } from "../store/users";
import { RenderService } from "./render-service";
import { RenderError, type Renderer } from "./renderer";

function appWith(render: Renderer["render"], timeoutMs = 50) {
  const service = new RenderService(
    { plantuml: { render } },
    { maxSourceBytes: 100, timeoutMs, cacheSize: 5 },
  );
  const users = createMemoryUserStore();
  const auth = createAuthService({
    users,
    sessionSecret: "s".repeat(32),
    sessionTtlSeconds: 3600,
  });
  return createApp({
    auth,
    library,
    localUser: { id: "u1", username: "ada" },
    render: { service, maxBodyBytes: 1000 },
  });
}
const library = createLibraryService(createMemoryLibraryStore());
const ok: Renderer["render"] = async () => ({
  body: new TextEncoder().encode("<svg/>"),
  contentType: "image/svg+xml",
});

const post = (app: ReturnType<typeof appWith>, body: unknown) =>
  app.request("/render", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /render", () => {
  it("422s Mermaid as unsupported_format: the browser draws it", async () => {
    const app = appWith(ok);
    for (const extra of [{}, { themeId: "plain" }, { preamble: "x" }]) {
      const res = await post(app, { source: "flowchart LR", format: "mermaid", ...extra });
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({
        error: "unsupported_format",
        message: expect.stringContaining("drawn in the browser"),
      });
    }
  });

  it("requires a session", async () => {
    const service = new RenderService(
      { plantuml: { render: ok } },
      { maxSourceBytes: 100, timeoutMs: 50, cacheSize: 5 },
    );
    const users = createMemoryUserStore();
    const auth = createAuthService({
      users,
      sessionSecret: "s".repeat(32),
      sessionTtlSeconds: 3600,
    });
    const app = createApp({
      auth,
      library,
      render: { service, maxBodyBytes: 1000 },
    });
    const res = await app.request("/render", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "a" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns the SVG", async () => {
    const res = await post(appWith(ok), { source: "@startuml\nA->B\n@enduml" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(await res.text()).toBe("<svg/>");
  });

  it("400s a malformed body", async () => {
    expect((await post(appWith(ok), "{nope")).status).toBe(400);
    expect((await post(appWith(ok), { source: "" })).status).toBe(400);
  });

  it("422s invalid PlantUML with message and line", async () => {
    const app = appWith(async () => {
      throw new RenderError("invalid_source", "Syntax Error?", 4);
    });
    const res = await post(app, { source: "bad" });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "invalid_source",
      message: "Syntax Error?",
      line: 4,
    });
  });

  it("413s oversized source", async () => {
    expect((await post(appWith(ok), { source: "x".repeat(101) })).status).toBe(413);
  });

  it("413s an oversized request body", async () => {
    expect((await post(appWith(ok), { source: "x".repeat(5000) })).status).toBe(413);
  });

  it("504s on timeout", async () => {
    const res = await post(
      appWith(() => new Promise(() => {}), 20),
      { source: "a" },
    );
    expect(res.status).toBe(504);
  });

  it("422s a remote include", async () => {
    const res = await post(appWith(ok), { source: "@startuml\n!include http://evil/x\n@enduml" });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { line: number }).line).toBe(2);
  });

  it("422s a format with no renderer", async () => {
    const res = await post(appWith(ok), { source: "a", format: "graphviz" });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { message: string }).message).toContain("graphviz");
  });

  it("serves an identical second request from cache", async () => {
    let calls = 0;
    const app = appWith(async (...a) => {
      calls++;
      return ok(...a);
    });
    await post(app, { source: "a" });
    await post(app, { source: "a" });
    expect(calls).toBe(1);
  });
});

describe("POST /render rate limit", () => {
  const limited = (user: { id: string }) => {
    const service = new RenderService(
      { plantuml: { render: ok } },
      { maxSourceBytes: 100, timeoutMs: 50, cacheSize: 5 },
    );
    const users = createMemoryUserStore();
    return createApp({
      auth: createAuthService({ users, sessionSecret: "s".repeat(32), sessionTtlSeconds: 3600 }),
      library,
      localUser: { id: user.id, username: user.id },
      render: { service, maxBodyBytes: 1000, rateLimiter },
    });
  };
  const rateLimiter = createRateLimiter(2, 60_000);
  const call = (app: ReturnType<typeof limited>) => post(app, { source: "a" });

  it("429s with a retry hint past the limit, without affecting other users", async () => {
    const a = limited({ id: "a" });
    expect((await call(a)).status).toBe(200);
    expect((await call(a)).status).toBe(200);
    const res = await call(a);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await res.json()).toMatchObject({ error: "rate_limited" });
    expect((await call(limited({ id: "b" }))).status).toBe(200);
  });
});
