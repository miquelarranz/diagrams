import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { beforeAll, describe, expect, it } from "vitest";
import { withWeb } from "./web-endpoint";

let app: Hono;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "web-"));
  await writeFile(join(dir, "index.html"), "<html>app</html>");
  await mkdir(join(dir, "assets"));
  await writeFile(join(dir, "assets", "main.js"), "console.log(1)");
  const inner = new Hono();
  inner.get("/health", (c) => c.json({ status: "ok" }));
  inner.get("/diagrams", (c) => c.json(["api"]));
  inner.all("/mcp", (c) => c.text("mcp"));
  app = withWeb(inner, dir);
});

describe("withWeb", () => {
  it("serves index.html at the root", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toBe("<html>app</html>");
    expect(res.headers.get("content-type")).toContain("text/html");
  });

  it("serves a client route as html and a missing asset as 404", async () => {
    expect((await app.request("/settings")).headers.get("content-type")).toContain("text/html");
    expect((await app.request("/assets/missing.js")).status).toBe(404);
  });

  it("serves assets with their content type", async () => {
    const res = await app.request("/assets/main.js");
    expect(res.headers.get("content-type")).toContain("javascript");
    expect(await res.text()).toBe("console.log(1)");
  });

  it("falls back to index.html for client routes", async () => {
    const res = await app.request("/settings");
    expect(await res.text()).toBe("<html>app</html>");
  });

  it("strips /api and calls the API", async () => {
    const res = await app.request("/api/diagrams");
    expect(await res.json()).toEqual(["api"]);
  });

  it("leaves /mcp and /health to the API", async () => {
    expect(await (await app.request("/mcp", { method: "POST" })).text()).toBe("mcp");
    expect(await (await app.request("/health")).json()).toEqual({ status: "ok" });
  });

  it("does not turn an unknown API path into the web app", async () => {
    expect((await app.request("/api/nope")).status).toBe(404);
  });

  it("refuses to read outside the folder", async () => {
    const res = await app.request("/..%2f..%2fetc/passwd");
    expect(await res.text()).not.toContain("root:");
  });
});
