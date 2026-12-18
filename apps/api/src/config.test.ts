import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

const secret = { SESSION_SECRET: "s".repeat(32) };

describe("loadConfig", () => {
  it("applies defaults", () => {
    const c = loadConfig({ DATABASE_URL: "postgres://x", ...secret });
    expect(c.PORT).toBe(3000);
    expect(c.PLANTUML_URL).toBe("http://localhost:8080");
    expect(c.RENDER_MAX_SOURCE_BYTES).toBe(65536);
    expect(c.RENDER_TIMEOUT_MS).toBe(10000);
    expect(c.RENDER_CACHE_SIZE).toBe(200);
  });

  it("names the missing variable", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL: required but not set/);
  });

  it("rejects an invalid value", () => {
    expect(() => loadConfig({ DATABASE_URL: "x", PORT: "abc", ...secret })).toThrow(/PORT/);
  });

  it("defaults AUTH_MODE to required and demands a session secret", () => {
    expect(loadConfig({ DATABASE_URL: "x", ...secret }).AUTH_MODE).toBe("required");
    expect(() => loadConfig({ DATABASE_URL: "x" })).toThrow(/SESSION_SECRET/);
  });

  it("allows AUTH_MODE=none without a secret on a local address", () => {
    expect(loadConfig({ DATABASE_URL: "x", AUTH_MODE: "none" }).AUTH_MODE).toBe("none");
  });

  it("refuses AUTH_MODE=none on a non-local address", () => {
    expect(() => loadConfig({ DATABASE_URL: "x", AUTH_MODE: "none", HOST: "0.0.0.0" })).toThrow(
      /local address/,
    );
  });

  describe("STORAGE=filesystem", () => {
    const fs = { STORAGE: "filesystem", DATA_DIR: "/tmp/d", AUTH_MODE: "none" };

    it("needs no database", () => {
      const c = loadConfig(fs);
      expect(c.STORAGE).toBe("filesystem");
      expect(c.DATA_DIR).toBe("/tmp/d");
    });

    it("needs DATA_DIR", () => {
      expect(() => loadConfig({ ...fs, DATA_DIR: undefined })).toThrow(/DATA_DIR: required/);
    });

    it("needs AUTH_MODE=none", () => {
      expect(() => loadConfig({ ...fs, AUTH_MODE: "required", ...secret })).toThrow(/AUTH_MODE/);
    });

    it("allows a non-local HOST only inside the container", () => {
      expect(loadConfig({ ...fs, HOST: "0.0.0.0", IN_CONTAINER: "true" }).HOST).toBe("0.0.0.0");
      expect(() =>
        loadConfig({ DATABASE_URL: "x", AUTH_MODE: "none", HOST: "0.0.0.0", IN_CONTAINER: "true" }),
      ).toThrow(/local address/);
    });

    it("still binds to a local address only", () => {
      expect(() => loadConfig({ ...fs, HOST: "0.0.0.0" })).toThrow(/local address/);
    });
  });
});
