import { describe, expect, it } from "vitest";
import { healthSchema } from "./health";

describe("healthSchema", () => {
  it("accepts ok", () => expect(healthSchema.parse({ status: "ok" })).toEqual({ status: "ok" }));
  it("rejects anything else", () =>
    expect(healthSchema.safeParse({ status: "down" }).success).toBe(false));
});
