import { describe, expect, it } from "vitest";
import { downloadName, svgSize } from "./preview-export";

describe("downloadName", () => {
  it("uses the title and strips path characters", () => {
    expect(downloadName("Orders", "svg")).toBe("Orders.svg");
    expect(downloadName("a/b: c", "png")).toBe("a-b- c.png");
    expect(downloadName("  ", "png")).toBe("diagram.png");
  });
});

describe("svgSize", () => {
  it("reads width and height", () => {
    expect(svgSize('<svg width="420px" height="260">')).toEqual({ width: 420, height: 260 });
  });
  it("falls back to the viewBox", () => {
    expect(svgSize('<svg viewBox="0 0 460 260">')).toEqual({ width: 460, height: 260 });
  });
});
