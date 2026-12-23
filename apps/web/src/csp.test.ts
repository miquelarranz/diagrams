import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("index.html", () => {
  // Mermaid loads pictures and fonts named in a source while drawing it, before any sanitising.
  it("lets pictures, fonts and styles come from the app only", () => {
    const html = readFileSync("index.html", "utf8");
    const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(policy).toContain("img-src 'self' data: blob:;");
    expect(policy).toContain("font-src 'self' data:;");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
  });
});
