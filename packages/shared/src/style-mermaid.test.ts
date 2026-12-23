import { describe, expect, it } from "vitest";
import { PLANTUML_STYLE_SETTINGS, type Style } from "./style";
import {
  buildMermaidPreamble,
  MERMAID_STYLE_SETTINGS,
  mermaidThemeStyle,
  parseMermaidPreamble,
} from "./style-mermaid";

const ALL: Style = {
  background: "#F4F8FF",
  textColor: "#1E3A8A",
  accent: "#2563EB",
  lineColor: "#111111",
  font: "DejaVu Serif",
  fontSize: 13,
  cornerRadius: 6,
  lineThickness: 1.5,
  shadows: true,
  componentFill: "#000001",
  componentBorder: "#000002",
  componentText: "#000003",
  sequenceFill: "#000004",
  sequenceBorder: "#000005",
  sequenceText: "#000006",
  flowFill: "#000007",
  flowBorder: "#000008",
  flowText: "#000009",
};

const config = (preamble: string) => {
  const json = /%%\{init: ([\s\S]*)\}%%/.exec(preamble)?.[1];
  return JSON.parse(json ?? "null");
};

describe("buildMermaidPreamble", () => {
  it("writes a marked init directive", () => {
    const text = buildMermaidPreamble({ background: "#F4F8FF" }, "");
    const lines = text.split("\n");
    expect(lines[0]).toBe("%% visual style start");
    expect(lines.at(-1)).toBe("%% visual style end");
    expect(config(text)).toEqual({
      themeVariables: { background: "#F4F8FF", edgeLabelBackground: "#F4F8FF" },
    });
  });

  it("translates the colours, the accent with a light tint, the font and the size", () => {
    const { themeVariables, fontFamily, fontSize } = config(buildMermaidPreamble(ALL, ""));
    expect(themeVariables).toMatchObject({
      background: "#F4F8FF",
      primaryTextColor: "#1E3A8A",
      primaryBorderColor: "#2563EB",
      primaryColor: "#E5ECFD",
      lineColor: "#111111",
      fontSize: "13px",
    });
    expect(themeVariables.fontFamily).toContain("DejaVu Serif");
    expect(fontFamily).toBe(themeVariables.fontFamily);
    expect(fontSize).toBe(13);
  });

  it("has a translation for every setting", () => {
    for (const { key } of PLANTUML_STYLE_SETTINGS) {
      expect(buildMermaidPreamble({ [key]: ALL[key] }, ""), key).not.toBe("");
    }
  });

  it("keeps flowchart and sequence settings to their own diagram type", () => {
    const css = (style: Style) => config(buildMermaidPreamble(style, "")).themeCSS as string;
    for (const rule of css({ flowFill: "#000007" }).split("\n")) {
      expect(rule).toContain('[id*="-flowchart-"]');
    }
    expect(css({ sequenceFill: "#000004" })).toContain("rect.actor");
    expect(css({ sequenceFill: "#000004" })).not.toContain("flowchart");
  });

  it("reaches every path of a hand-drawn node, whatever holds it", () => {
    const css = (style: Style) => config(buildMermaidPreamble(style, "")).themeCSS as string;
    const node = '.rough-node[id*="-flowchart-"]';
    // Diamonds, hexagons and the like hold their two paths with no `.label-container` around.
    expect(css({ flowFill: "#000007" })).toContain(
      `${node} path:first-child:not(:only-child) { stroke: #000007; }`,
    );
    expect(css({ flowBorder: "#000008" })).toContain(
      `${node} path:nth-child(2), ${node} path:only-child { stroke: #000008; }`,
    );
    for (const style of [{ lineThickness: 4 }, { shadows: true }]) {
      expect(css(style)).toContain(".rough-node path:nth-child(2), .rough-node path:only-child");
    }
  });

  it("switches shadows off as well as on", () => {
    expect(config(buildMermaidPreamble({ shadows: false }, "")).themeCSS).toContain("filter: none");
    expect(config(buildMermaidPreamble({ shadows: true }, "")).themeCSS).toContain("drop-shadow(");
  });

  it("puts the block after the kept text and writes nothing for an empty style", () => {
    expect(buildMermaidPreamble({}, "%% mine")).toBe("%% mine");
    expect(buildMermaidPreamble({ fontSize: 12 }, "%% mine")).toMatch(/^%% mine\n%% visual style/);
  });

  it("refuses values that were not validated", () => {
    const bad = { flowFill: "red} * { display: none" } as Style;
    expect(() => buildMermaidPreamble(bad, "")).toThrow();
  });
});

describe("parseMermaidPreamble", () => {
  it("reads back what was written", () => {
    const kept = '%% mine\n%%{init: {"theme": "forest"}}%%';
    expect(parseMermaidPreamble(buildMermaidPreamble(ALL, kept))).toEqual({ style: ALL, kept });
    expect(parseMermaidPreamble(buildMermaidPreamble({ shadows: false }, ""))).toEqual({
      style: { shadows: false },
      kept: "",
    });
  });

  it("leaves text without a block alone", () => {
    const text = '%%{init: {"themeVariables": {"lineColor": "#000000"}}}%%';
    expect(parseMermaidPreamble(text)).toEqual({ style: {}, kept: text });
  });

  it("merges several blocks, a later one winning", () => {
    const text = buildMermaidPreamble(
      { fontSize: 12, accent: "#2563EB" },
      buildMermaidPreamble({ fontSize: 18, cornerRadius: 4 }, ""),
    );
    expect(parseMermaidPreamble(text)).toEqual({
      style: { fontSize: 12, accent: "#2563EB", cornerRadius: 4 },
      kept: "",
    });
  });

  it("moves what the pickers cannot express out of the block", () => {
    const text = [
      "%% visual style start",
      '%%{init: {"themeVariables": {"lineColor": "#000000", "noteBkgColor": "#FFFFFF"}, "themeCSS": ".x { fill: red }"}}%%',
      "%% visual style end",
    ].join("\n");
    const { style, kept } = parseMermaidPreamble(text);
    expect(style).toEqual({ lineColor: "#000000" });
    expect(config(kept)).toEqual({
      themeVariables: { noteBkgColor: "#FFFFFF" },
      themeCSS: ".x { fill: red }",
    });
  });

  it("keeps a block it cannot read", () => {
    const text = "%% visual style start\n%%{init: {nope}}%%\n%% visual style end";
    expect(parseMermaidPreamble(text)).toEqual({ style: {}, kept: text });
  });
});

describe("mermaidThemeStyle", () => {
  it("shows a theme's own variables under the block", () => {
    const theme = `%%{init: {"themeVariables": {"background": "#003153", "primaryBorderColor": "#FFFFFF", "lineColor": "red"}}}%%`;
    expect(mermaidThemeStyle(buildMermaidPreamble({ fontSize: 12 }, theme))).toEqual({
      background: "#003153",
      accent: "#FFFFFF",
      fontSize: 12,
    });
  });
});

describe("MERMAID_STYLE_SETTINGS", () => {
  it("names the flow settings after nodes", () => {
    expect(MERMAID_STYLE_SETTINGS.find((s) => s.key === "flowFill")?.label).toBe("Node fill");
  });
});
