import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("applies defaults", () => {
    const c = loadConfig({ DATABASE_URL: "postgres://x" });
    expect(c.PORT).toBe(3000);
    expect(c.PLANTUML_URL).toBe("http://localhost:8080");
  });

  it("names the missing variable", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL: required but not set/);
  });

  it("rejects an invalid value", () => {
    expect(() => loadConfig({ DATABASE_URL: "x", PORT: "abc" })).toThrow(/PORT/);
  });
});
