import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { EventBus } from "../events";
import type { AuthEnv } from "./require-auth";

export const HEARTBEAT_MS = 25_000;

/** `GET /events`: server-sent change events for the signed-in user only. Mounted behind the guard. */
export function eventsRoutes(bus: EventBus, heartbeatMs = HEARTBEAT_MS) {
  const app = new Hono<AuthEnv>();
  app.get("/events", (c) => {
    const userId = c.get("user").id;
    c.header("Cache-Control", "no-cache");
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      let n = 0;
      const unsubscribe = bus.subscribe(userId, (event) => {
        void stream.writeSSE({ id: String(++n), event: "change", data: JSON.stringify(event) });
      });
      stream.onAbort(unsubscribe);
      // Tell the client it is connected; it refetches on every (re)connect to catch up.
      await stream.writeSSE({ event: "ready", data: "{}" });
      while (!stream.aborted) {
        await stream.sleep(heartbeatMs);
        if (!stream.aborted) await stream.write(": ping\n\n");
      }
      unsubscribe();
    });
  });
  return app;
}
