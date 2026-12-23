import { buildMermaidPreamble, type Style, THEMES } from "@diagrams/shared";
import { describe, expect, it } from "vitest";
import { composeMermaidConfig, parseMermaidTheme } from "./mermaid-theme";

const init = (json: string) => `%%{init: ${json}}%%`;

describe("parseMermaidTheme", () => {
  it("reads the init directive, over several lines, between comments", () => {
    const text = `%% visual style start
%%{init: {
  "theme": "base",
  "themeVariables": { "primaryColor": "#DCE8FF" }
}}%%
%% visual style end
`;
    expect(parseMermaidTheme(text)).toEqual({
      theme: "base",
      themeVariables: { primaryColor: "#DCE8FF" },
    });
  });

  it("merges several directives, the later one winning, and takes single quotes", () => {
    const text = `${init('{"theme":"base","themeVariables":{"a":"1","b":"1"}}')}
%%{initialize: {'themeVariables': {'b': '2'}}}%%`;
    expect(parseMermaidTheme(text)).toEqual({
      theme: "base",
      themeVariables: { a: "1", b: "2" },
    });
  });

  it("is empty for an empty theme or comments only", () => {
    expect(parseMermaidTheme("")).toEqual({});
    expect(parseMermaidTheme("\n%% nothing here\n")).toEqual({});
  });

  it.each([
    ["broken JSON", init('{"theme": base}')],
    ["no closing", '%%{init: {"theme":"base"}'],
    ["not an object", init("[1]")],
    ["another directive", "%%{wrap}%%"],
    ["other text", "skinparam shadowing false"],
  ])("rejects %s", (_, text) => {
    expect(() => parseMermaidTheme(text)).toThrow(/Theme/);
  });

  it("drops what a theme may not change", () => {
    const text = init(
      '{"securityLevel":"loose","maxEdges":9999,"htmlLabels":true,"flowchart":{"htmlLabels":true,"curve":"step"},"themeCSS":"a{b:url(x)}","__proto__":{"x":1},"look":"handDrawn"}',
    );
    expect(parseMermaidTheme(text)).toEqual({ flowchart: { curve: "step" }, look: "handDrawn" });
  });

  it("reads every built-in mermaid theme", () => {
    const builtins = THEMES.filter((t) => t.format === "mermaid");
    expect(builtins.map((t) => t.name)).toEqual(["Plain", "Blueprint", "Sketchy outline"]);
    for (const t of builtins) expect(parseMermaidTheme(t.preamble)).toHaveProperty("theme");
  });
});

describe("composeMermaidConfig", () => {
  const theme = {
    theme: "base" as const,
    themeCSS: ".x{}",
    look: "handDrawn" as const,
    themeVariables: { primaryColor: "#111", lineColor: "#222" },
  };

  it("lets what the source says win", () => {
    expect(composeMermaidConfig(theme, { themeVariables: { primaryColor: "#999" } })).toEqual({
      ...theme,
      themeVariables: { primaryColor: "#999", lineColor: "#222" },
    });
  });

  it("drops the theme's colours when the source names a theme of its own", () => {
    expect(composeMermaidConfig(theme, { theme: "forest" })).toEqual({
      theme: "forest",
      look: "handDrawn",
    });
  });
});

describe("the visual style in a Mermaid theme", () => {
  const theme = (style: Style, kept = "") =>
    parseMermaidTheme(buildMermaidPreamble(style, kept)) as Record<string, never>;
  const under = `%%{init: {"themeCSS": ".a { fill: red; }"}}%%`;

  it("adds its CSS to the theme's instead of replacing it", () => {
    expect(theme({ cornerRadius: 4 }, under).themeCSS).toMatch(/^\.a \{ fill: red; \}\n.*rx: 4px/s);
  });

  it("gives way to the variables a source sets itself, and to their colour rules", () => {
    const styled = theme({ accent: "#2563EB", flowFill: "#000007", flowBorder: "#000008" });
    const config = composeMermaidConfig(styled, {
      themeVariables: { primaryColor: "#FF0000" },
    }) as { themeVariables: Record<string, unknown>; themeCSS: string };
    expect(config.themeVariables.primaryColor).toBe("#FF0000");
    expect(config.themeVariables).not.toHaveProperty("mainBkg");
    expect(config.themeVariables.primaryBorderColor).toBe("#2563EB");
    expect(config.themeCSS).not.toContain("#000007");
    expect(config.themeCSS).toContain("#000008");
  });

  it("gives way to a source's own font and size", () => {
    const styled = theme({ font: "DejaVu Serif", fontSize: 20 });
    const config = composeMermaidConfig(styled, { fontSize: 11 }) as Record<string, never>;
    expect(config.fontSize).toBe(11);
    expect(config.themeVariables).not.toHaveProperty("fontSize");
    expect(config.themeVariables).toHaveProperty("fontFamily");
  });
});
