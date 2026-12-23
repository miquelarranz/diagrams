import { describe, expect, it } from "vitest";
import { assertDrawable } from "./mermaid-limits";

const lines = (n: number, line: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => line(i)).join("\n");

/** The two sources that froze the tab: 36 s and over 3 minutes. */
const denseClass = `classDiagram\n${lines(400, (i) => `C${i} --> C${(i * 13 + 1) % 400}\nC${i} --> C${(i * 7 + 3) % 400}`)}`;
const hugeMindmap = `mindmap\n root\n${lines(3000, (i) => `  n${i}`)}`;

describe("assertDrawable", () => {
  it.each([
    ["classDiagram", denseClass],
    ["mindmap", hugeMindmap],
    ["er", `erDiagram\n${lines(400, (i) => `A${i} ||--o{ B${i} : has`)}`],
    // ER needs no line breaks between relations.
    ["er", `erDiagram ${"A ||--o{ B : x ".repeat(400)}`],
    ["stateDiagram", `stateDiagram-v2\n${lines(400, (i) => `S${i} --> S${i + 1}`)}`],
    ["sequence", `sequenceDiagram\n${lines(4000, () => "A->>B: m")}`],
    ["sequence", `sequenceDiagram\n${"A->>B: m;".repeat(4000)}`],
    ["flowchart-v2", `flowchart TD\n${lines(700, (i) => `n${i}`)}`],
    ["flowchart-v2", `flowchart TD\n${"a&".repeat(2000)}b`],
    ["requirement", `requirementDiagram\n${lines(400, (i) => `element e${i}`)}`],
    [undefined, lines(400, (i) => `x${i}`)],
  ])("refuses a %s diagram that would freeze the page", (type, source) => {
    expect(() => assertDrawable(type, source)).toThrow(/too large/i);
  });

  it.each([
    ["mindmap", `mindmap\n root\n${lines(250, (i) => `  n${i}`)}`],
    ["classDiagram", `classDiagram\n${lines(500, (i) => `class C${i}`)}`],
    ["er", `erDiagram\n${lines(50, (i) => `E${i} {\n${lines(8, (j) => `string a${j}`)}\n}`)}`],
    ["sequence", `sequenceDiagram\n${lines(1400, () => "A-->>B: m")}`],
    ["flowchart-v2", `flowchart TD\n${lines(490, (i) => `n${i} --> n${i + 1}`)}`],
    ["gantt", `gantt\n${lines(1000, (i) => `t${i} : 1d`)}`],
    // Blank lines and comments draw nothing.
    ["mindmap", `mindmap\n root\n${"\n%% note\n".repeat(1000)}`],
  ])("accepts an ordinary large %s diagram", (type, source) => {
    expect(() => assertDrawable(type, source)).not.toThrow();
  });

  it.each([
    "block-beta\n  columns 1\n  a\n  space:3000000\n  b",
    "block-beta\n  a:3000000",
    "block-beta\n  block:group : 3000000\n    a\n  end",
    "block-beta\n  columns 3000000\n  a",
    `block-beta\n${lines(20, () => "  space:90")}`,
  ])("refuses a short block source that stands for a huge drawing: %s", (source) => {
    expect(() => assertDrawable("block", source)).toThrow(/too large/i);
  });

  it("accepts block widths and spaces of an ordinary size", () => {
    const source = `block-beta\n  columns 3\n  a["at 12:3000"] space:2 b:3\n  style a stroke-width:4px`;
    expect(() => assertDrawable("block", source)).not.toThrow();
  });

  it("refuses a short packet source that stands for a huge drawing", () => {
    for (const source of ['packet\n0-2000000: "x"', `packet\n${lines(20, () => '+9000: "x"')}`]) {
      expect(() => assertDrawable("packet", source)).toThrow(/too large/i);
    }
    expect(() => assertDrawable("packet", 'packet\n0-15: "a"\n+16: "b"')).not.toThrow();
  });
});
