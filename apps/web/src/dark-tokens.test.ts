import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "index.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g))
    vars[m[1] as string] = (m[2] as string).trim();
  return vars;
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const dark = block("html.dark");
const light = block(":root");

describe("dark palette", () => {
  it("uses the designed values", () => {
    expect(dark).toMatchObject({
      accent: "#2563eb",
      "accent-fg": "#7ca6ff",
      "accent-soft": "#1a2744",
      ink: "#e8eaed",
      "ink-2": "#c3c8d0",
      muted: "#9ba2ad",
      sidebar: "#17181b",
      canvas: "#121316",
      card: "#1c1d21",
      line: "#2c2e33",
      folder: "#e3b45c",
      success: "#4cc77d",
      danger: "#ff7b6e",
    });
  });

  it("keeps accent-fg equal to accent in light", () => {
    expect(light["accent-fg"]).toBe(light.accent);
  });

  it("keeps the preview paper the same in both modes", () => {
    expect(dark.paper ?? light.paper).toBe(light.paper);
    expect(light.paper).toBe("#f7f6f3");
  });

  it.each(["ink", "ink-2", "muted", "accent-fg", "folder", "success", "danger", "line-number"])(
    "%s is 4.5:1 on canvas, sidebar and card",
    (token) => {
      for (const bg of ["canvas", "sidebar", "card"]) {
        expect(contrast(dark[token] as string, dark[bg] as string)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("has white text on accent at 4.5:1", () => {
    expect(contrast("#ffffff", dark.accent as string)).toBeGreaterThanOrEqual(4.5);
  });
});
