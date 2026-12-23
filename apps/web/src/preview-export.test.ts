import { afterEach, describe, expect, it, vi } from "vitest";
import { copyImage, downloadName, loadFonts, svgSize } from "./preview-export";

afterEach(() => vi.unstubAllGlobals());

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

describe("loadFonts", () => {
  it("loads every font the drawing names, once", async () => {
    const load = vi.fn(async (_font: string) => []);
    Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
    await loadFonts(
      `<svg xmlns="http://www.w3.org/2000/svg"><style>#a{font-family:"DejaVu Sans", serif;fill:red}#a text{font-family: Verdana !important}</style><text font-family="Verdana">a</text><text style="font-family: monospace">b</text></svg>`,
    );
    expect(load.mock.calls.map((c) => c[0]).sort()).toEqual([
      '16px "DejaVu Sans", serif',
      "16px Verdana",
      "16px monospace",
    ]);
    Reflect.deleteProperty(document, "fonts");
  });

  it("carries on when a font cannot be loaded or the browser has no font API", async () => {
    await expect(loadFonts('<svg font-family="x"/>')).resolves.toBeUndefined();
    const load = vi.fn(async () => Promise.reject(new SyntaxError("bad")));
    Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
    await expect(
      loadFonts('<svg xmlns="http://www.w3.org/2000/svg" font-family="inherit"/>'),
    ).resolves.toBeUndefined();
    Reflect.deleteProperty(document, "fonts");
  });
});

describe("copyImage", () => {
  it("writes the PNG to the clipboard at once, without waiting for it", async () => {
    const write = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { write } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(readonly items: Record<string, Promise<Blob>>) {}
      },
    );
    const png = new Promise<Blob>(() => {});
    const done = copyImage(png);
    // Safari refuses a write that comes after an await.
    expect(write).toHaveBeenCalledWith([expect.objectContaining({ items: { "image/png": png } })]);
    await done;
  });

  it("fails where the browser cannot copy images", async () => {
    vi.stubGlobal("navigator", {});
    await expect(copyImage(Promise.reject(new Error("no png")))).rejects.toThrow(/copy/i);
  });
});
