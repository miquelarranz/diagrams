import { describe, expect, it } from "vitest";
import { createEventBus } from "./events";
import { libraryTestApp } from "./test-app";

/** Opens GET /events and collects the `change` events until `stop()`. */
async function listen(app: Awaited<ReturnType<typeof libraryTestApp>>["app"], cookie: string) {
  const ctl = new AbortController();
  const res = await app.request("/events", { headers: { cookie }, signal: ctl.signal });
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const pump = (async () => {
    try {
      while (reader) {
        const { done, value } = await reader.read();
        if (done) return;
        text += decoder.decode(value);
      }
    } catch {
      /* aborted */
    }
  })();
  const changes = () =>
    [...text.matchAll(/event: change\ndata: (.*)\n/g)].map((m) => JSON.parse(m[1] as string));
  const settle = () => new Promise((r) => setTimeout(r, 20));
  return {
    res,
    changes,
    settle,
    text: () => text,
    stop: async () => {
      ctl.abort();
      await reader?.cancel().catch(() => {});
      await pump;
    },
  };
}

describe("event bus", () => {
  it("only reaches listeners of the same user and stops after unsubscribe", () => {
    const bus = createEventBus();
    const a: unknown[] = [];
    const b: unknown[] = [];
    const off = bus.subscribe("a", (e) => a.push(e));
    bus.subscribe("b", (e) => b.push(e));
    bus.publish("a", { type: "folder", action: "created", id: "1" });
    off();
    bus.publish("a", { type: "folder", action: "created", id: "2" });
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(0);
  });
});

describe("GET /events", () => {
  it("requires a session", async () => {
    const { app } = await libraryTestApp();
    expect((await app.request("/events")).status).toBe(401);
  });

  it("streams diagram and folder changes of the signed-in user", async () => {
    const { app, as, cookie } = await libraryTestApp();
    const live = await listen(app, cookie("ada"));
    expect(live.res.headers.get("content-type")).toContain("text/event-stream");
    const folder = (await as("ada")("POST", "/folders", { name: "f" })).body;
    const d = (await as("ada")("POST", "/diagrams", { title: "t", source: "a" })).body;
    await as("ada")("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, source: "b" });
    await live.settle();
    await live.stop();
    expect(live.text()).toContain("event: ready");
    expect(live.changes()).toEqual([
      { type: "folder", action: "created", id: folder.id },
      { type: "diagram", action: "created", id: d.id, version: 1 },
      { type: "diagram", action: "updated", id: d.id, version: 2 },
    ]);
  });

  it("does not leak one user's events to another", async () => {
    const { app, as, cookie } = await libraryTestApp();
    const bob = await listen(app, cookie("bob"));
    await as("ada")("POST", "/diagrams", { title: "secret", source: "x" });
    await as("ada")("POST", "/folders", { name: "secret" });
    await bob.settle();
    await bob.stop();
    expect(bob.changes()).toEqual([]);
    expect(bob.text()).not.toContain("secret");
  });

  it("emits nothing for a rejected write", async () => {
    const { app, as, cookie } = await libraryTestApp();
    const d = (await as("ada")("POST", "/diagrams", { title: "t", source: "a" })).body;
    const live = await listen(app, cookie("ada"));
    const stale = await as("ada")("PUT", `/diagrams/${d.id}`, { expectedVersion: 9, source: "b" });
    expect(stale.status).toBe(409);
    await live.settle();
    await live.stop();
    expect(live.changes()).toEqual([]);
  });
});
