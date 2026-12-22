import { describe, expect, it } from "vitest";
import { PLANTUML_STYLE_SETTINGS, type Style, styleSchema } from "./style";
import {
  buildPreamble,
  parsePreamble,
  STYLE_BLOCK_END,
  STYLE_BLOCK_START,
  styleToBlock,
} from "./style-plantuml";

const full: Style = {
  background: "#FFFFFF",
  textColor: "#1F2328",
  accent: "#2563EB",
  lineColor: "#555555",
  font: "DejaVu Serif",
  fontSize: 14,
  cornerRadius: 10,
  lineThickness: 1.5,
  shadows: false,
  componentFill: "#E8F1FB",
  componentBorder: "#112233",
  componentText: "#223344",
  sequenceFill: "#FDF1E3",
  sequenceBorder: "#334455",
  sequenceText: "#445566",
  flowFill: "#F7F7F7",
  flowBorder: "#556677",
  flowText: "#667788",
};

const block = (...lines: string[]) => [STYLE_BLOCK_START, ...lines, STYLE_BLOCK_END].join("\n");
const roundTrip = (style: Style, kept = "") => parsePreamble(buildPreamble(style, kept));

describe("style settings", () => {
  it("covers the shared and per-type settings with unique keys", () => {
    expect(PLANTUML_STYLE_SETTINGS.map((s) => s.key).sort()).toEqual(Object.keys(full).sort());
    for (const s of PLANTUML_STYLE_SETTINGS) {
      expect(s.label).not.toBe("");
      expect(styleSchema.safeParse({ [s.key]: s.default }).success).toBe(true);
    }
  });
});

describe("styleSchema", () => {
  it.each<[string, unknown]>([
    ["a named colour", { accent: "red" }],
    ["a short colour", { background: "#FFF" }],
    ["a colour with a directive", { accent: "#FFFFFF\n!include x" }],
    ["a small font", { fontSize: 7 }],
    ["a large font", { fontSize: 25 }],
    ["a fractional font size", { fontSize: 12.5 }],
    ["a negative corner", { cornerRadius: -1 }],
    ["a large corner", { cornerRadius: 31 }],
    ["a thin line", { lineThickness: 0.4 }],
    ["a thick line", { lineThickness: 4.5 }],
    ["a font the renderer lacks", { font: "Arial" }],
    ["a text switch", { shadows: "false" }],
    ["an unknown key", { nope: 1 }],
  ])("rejects %s", (_, style) => {
    expect(styleSchema.safeParse(style).success).toBe(false);
  });

  it("accepts the limits", () => {
    for (const style of [
      { fontSize: 8, cornerRadius: 0, lineThickness: 0.5 },
      { fontSize: 24, cornerRadius: 30, lineThickness: 4 },
    ])
      expect(styleSchema.parse(style)).toEqual(style);
  });
});

describe("styleToBlock", () => {
  it("writes nothing for an empty style", () => {
    expect(styleToBlock({})).toBe("");
    expect(buildPreamble({}, "title x\n")).toBe("title x\n");
  });

  it("writes only marked skinparam lines, never a directive", () => {
    const lines = styleToBlock(full).split("\n");
    expect(lines[0]).toBe(STYLE_BLOCK_START);
    expect(lines.at(-1)).toBe(STYLE_BLOCK_END);
    for (const line of lines.slice(1, -1)) expect(line).toMatch(/^skinparam \w+ [^\n!]+$/);
  });

  it("gives the accent a border and a light tint of it as fill", () => {
    const text = styleToBlock({ accent: "#000000" });
    expect(text).toContain("skinparam componentBorderColor #000000");
    expect(text).toContain("skinparam componentBackgroundColor #E0E0E0");
  });

  it("writes per-type lines after the accent so they win", () => {
    const text = styleToBlock({ accent: "#000000", componentBorder: "#111111" });
    expect(text.lastIndexOf("componentBorderColor #111111")).toBeGreaterThan(
      text.indexOf("componentBorderColor #000000"),
    );
  });

  it("refuses an invalid style", () => {
    expect(() => styleToBlock({ accent: "#000000\n!include x" })).toThrow();
  });
});

describe("parsePreamble", () => {
  it("round-trips a full style", () => {
    expect(roundTrip(full)).toEqual({ style: full, kept: "" });
  });

  it.each(Object.entries(full))("round-trips %s on its own and with an accent", (key, value) => {
    expect(roundTrip({ [key]: value })).toEqual({ style: { [key]: value }, kept: "" });
    const withAccent = { accent: "#2563EB", [key]: value };
    expect(roundTrip(withAccent)).toEqual({ style: withAccent, kept: "" });
  });

  it("round-trips per-type values equal to what the accent writes", () => {
    const style = { accent: "#000000", componentBorder: "#000000", flowFill: "#E0E0E0" };
    expect(roundTrip(style)).toEqual({ style, kept: "" });
  });

  it.each(["!theme plain", "title x\n", "a\r\nb\r", "\n\n  indented\n\n"])(
    "returns kept text %j unchanged",
    (kept) => {
      expect(roundTrip(full, kept)).toEqual({ style: full, kept });
      expect(roundTrip({}, kept)).toEqual({ style: {}, kept });
    },
  );

  it("keeps text on both sides of the block in order", () => {
    const text = `title a\n${block("skinparam backgroundColor #000000")}\ntitle b`;
    expect(parsePreamble(text)).toEqual({
      style: { background: "#000000" },
      kept: "title a\ntitle b",
    });
  });

  it("adopts plain top-level lines and drops them from the kept text", () => {
    const text = [
      "skinparam componentStyle rectangle",
      "skinparam Shadowing false",
      "  skinparam defaultFontSize 12",
      'skinparam defaultFontName "dejavu sans"',
      "skinparam sequenceParticipantBorderColor #123456",
      "skinparam ArrowColor #abcdef",
    ].join("\n");
    expect(parsePreamble(text)).toEqual({
      style: {
        shadows: false,
        fontSize: 12,
        font: "DejaVu Sans",
        sequenceBorder: "#123456",
        lineColor: "#abcdef",
      },
      kept: "skinparam componentStyle rectangle",
    });
  });

  it("reports a repeated value once, the last line winning", () => {
    const text = `skinparam backgroundColor #111111\n${block("skinparam backgroundColor #222222")}`;
    expect(parsePreamble(text)).toEqual({ style: { background: "#222222" }, kept: "" });
    const after = `${block("skinparam backgroundColor #222222")}\nskinparam backgroundColor #333333`;
    expect(parsePreamble(after)).toEqual({ style: { background: "#333333" }, kept: "" });
  });

  it("lets the accent override an earlier hand-written line, and a later one override the accent", () => {
    const line = "skinparam componentBorderColor #111111";
    const accent = styleToBlock({ accent: "#000000" });
    expect(parsePreamble(`${line}\n${accent}`).style).toEqual({ accent: "#000000" });
    expect(parsePreamble(`${accent}\n${line}`)).toEqual({
      style: { accent: "#000000", componentBorder: "#111111" },
      kept: "",
    });
  });

  it.each([
    "skinparam backgroundColor red",
    "skinparam backgroundColor #FFF",
    "skinparam defaultFontSize 40",
    "skinparam defaultFontName Arial",
    "skinparam shadowing maybe",
    "skinparam componentBorderColor<<db>> #111111",
    "skinparam rectangleBorderColor #111111",
    "' skinparam shadowing false",
    "skinparam component {\nskinparam shadowing false\n}",
    "skinparam activity {\n  BackgroundColor #F7F7F7\n}",
    "<style>\nskinparam shadowing false\n</style>",
    "!if (1 == 1)\nskinparam shadowing false\n!endif",
    "!procedure $p()\nskinparam shadowing false\n!endprocedure",
    "/' note\nskinparam shadowing false\n'/",
    "!unquoted procedure $p()\nskinparam shadowing false\n!endprocedure",
    "!final function $f()\nskinparam shadowing false\n!endfunction",
    "legend\nskinparam shadowing false\nendlegend",
    "legend top left\n{\nskinparam shadowing false\nend legend",
    "title\nskinparam shadowing false\nend title",
    "left header\nskinparam shadowing false\nendheader",
    "footer\nskinparam shadowing false\nend footer",
    "caption\nskinparam shadowing false\nend caption",
    "note as N\nskinparam shadowing false\nend note",
    "note left of A::b\nskinparam shadowing false\nendnote",
    "rnote over a\nskinparam shadowing false\nendrnote",
  ])("leaves %j as kept text", (text) => {
    expect(parsePreamble(text)).toEqual({ style: {}, kept: text });
  });

  it("adopts again after a nested section closes", () => {
    const nested = "skinparam component {\n}\n!function $f() !return 1\n/' c '/";
    expect(parsePreamble(`${nested}\nskinparam shadowing true`)).toEqual({
      style: { shadows: true },
      kept: nested,
    });
  });

  it.each([
    "legend right\n!if x\nendlegend",
    "title\n{\nend title",
    "title One line",
    "header One line",
    "right footer One line",
    "note left of a : one line",
    'note "one line" as N',
    "<style>\nnote {\n  BackgroundColor #FFFFFF\n}\n</style>",
    "<style>\nnote\n{\n  BackgroundColor #FFFFFF\n}\n</style>",
    "skinparam {\n  note {\n    BackgroundColor #FFFFFF\n  }\n}",
  ])("adopts after %j", (before) => {
    expect(parsePreamble(`${before}\nskinparam shadowing true`)).toEqual({
      style: { shadows: true },
      kept: before,
    });
  });

  it("keeps a line added inside the block that is not a setting", () => {
    const text = block("skinparam nodeBorderColor #999999", "title x", "skinparam shadowing true");
    expect(parsePreamble(text)).toEqual({
      style: { shadows: true },
      kept: "skinparam nodeBorderColor #999999\ntitle x",
    });
  });

  it("treats an unterminated start marker as ordinary text", () => {
    const text = `${STYLE_BLOCK_START}\ntitle x`;
    expect(parsePreamble(text)).toEqual({ style: {}, kept: text });
  });
});
