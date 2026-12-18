import { describe, expect, it } from "vitest";
import { healthSchema } from "./health";

describe("healthSchema", () => {
  it("accepts ok", () => expect(healthSchema.parse({ status: "ok" })).toEqual({ status: "ok" }));
  it("accepts a mode", () =>
    expect(healthSchema.parse({ status: "ok", mode: "local" })).toEqual({
      status: "ok",
      mode: "local",
    }));
  it("rejects an unknown mode", () =>
    expect(healthSchema.safeParse({ status: "ok", mode: "x" }).success).toBe(false));
  it("rejects anything else", () =>
    expect(healthSchema.safeParse({ status: "down" }).success).toBe(false));
});
