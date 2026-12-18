import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { withMcp } from "./mcp-endpoint";

const api = new Hono();
api.get("/auth/me", (c) => c.json({ id: "local", username: "local", role: "owner" }));
api.get("/diagrams", (c) => c.json([]));

const call = (app: Hono) =>
  app.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });

describe("/mcp without a token (local mode)", () => {
  it("is refused by default", async () => {
    expect((await call(withMcp(api))).status).toBe(401);
  });

  it("is served when anonymous access is on", async () => {
    const res = await call(withMcp(api, { anonymous: true }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: { tools: { name: string }[] } };
    expect(body.result.tools.map((t) => t.name)).toContain("create_diagram");
  });
});
