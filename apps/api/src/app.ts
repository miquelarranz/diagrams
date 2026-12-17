import { healthSchema } from "@diagrams/shared";
import { Hono } from "hono";

export function createApp() {
  const app = new Hono();
  app.get("/health", (c) => c.json(healthSchema.parse({ status: "ok" })));
  return app;
}
