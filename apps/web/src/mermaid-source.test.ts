import { describe, expect, it } from "vitest";
import {
  readDefaultStyle,
  readLinkStyle,
  readNodeStyle,
  sameDrawing,
  writeDefaultStyle,
  writeLinkStyle,
  writeNodeStyle,
} from "./mermaid-source";

const lines = (...all: string[]) => all.join("\n");
const SOURCE = lines("flowchart LR", "  UI[Web app] --> API[API]", "  API --> DB[(Orders)]");
const TEAL = { fill: "#CCEFE9" };

describe("node style lines", () => {
  it("adds one line for the node, updates it, and removes it again", () => {
    const added = writeNodeStyle(SOURCE, "API", TEAL);
    expect(added).toBe(`${SOURCE}\n  style API fill:#CCEFE9`);
    const updated = writeNodeStyle(added, "API", { fill: "#DCE8FF", stroke: "#0F766E" });
    expect(updated).toBe(`${SOURCE}\n  style API fill:#DCE8FF,stroke:#0F766E`);
    expect(readNodeStyle(updated, "API")).toEqual({ fill: "#DCE8FF", stroke: "#0F766E" });
    expect(writeNodeStyle(updated, "API", {})).toBe(SOURCE);
  });

  it("writes corners as rx and ry and reads them back", () => {
    const out = writeNodeStyle(SOURCE, "API", { corners: 6, color: "#1E3A8A" });
    expect(out).toBe(`${SOURCE}\n  style API color:#1E3A8A,rx:6px,ry:6px`);
    expect(readNodeStyle(out, "API")).toEqual({ color: "#1E3A8A", corners: 6 });
  });

  it("changes only the clicked node's own line, keeping what else it sets", () => {
    const source = lines(
      SOURCE,
      "  style API fill:#f9f,stroke-width:4px;",
      "  style APIX fill:#000",
      "  %% style API fill:#111",
    );
    const out = writeNodeStyle(source, "API", TEAL);
    expect(out).toBe(source.replace("fill:#f9f", "fill:#CCEFE9"));
    expect(writeNodeStyle(out, "API", {})).toBe(source.replace("fill:#f9f,", ""));
  });

  it("sets the last of several lines and resets them all", () => {
    const source = lines(SOURCE, "  style API fill:#111111", "  style API stroke:#222222");
    expect(readNodeStyle(source, "API")).toEqual({ fill: "#111111", stroke: "#222222" });
    expect(writeNodeStyle(source, "API", { fill: "#333333", stroke: "#222222" })).toBe(
      lines(SOURCE, "  style API fill:#333333", "  style API stroke:#222222"),
    );
    expect(writeNodeStyle(source, "API", {})).toBe(SOURCE);
  });

  it("leaves front matter, directives and multi-line labels alone", () => {
    const source = lines(
      "---",
      "title: x",
      "style API fill:#000000",
      "---",
      "%%{init: {",
      "style API fill:#000000",
      "}}%%",
      "flowchart LR",
      '  API["first',
      "  style API fill:#000000",
      '  last"]',
    );
    expect(readNodeStyle(source, "API")).toEqual({});
    expect(writeNodeStyle(source, "API", TEAL)).toBe(`${source}\n  style API fill:#CCEFE9`);
  });

  it("keeps the line endings and a final newline", () => {
    const source = "flowchart LR\r\n    A --> B\r\n";
    const out = writeNodeStyle(source, "A", TEAL);
    expect(out).toBe("flowchart LR\r\n    A --> B\r\n    style A fill:#CCEFE9\r\n");
    expect(writeNodeStyle(out, "A", {})).toBe(source);
  });
});

describe("classDef default", () => {
  it("adds, updates and removes its line, not other classes", () => {
    const source = lines(SOURCE, "  classDef hot fill:#f00", "  classDef default,warm fill:#0f0");
    const out = writeDefaultStyle(source, TEAL);
    expect(out).toBe(`${source}\n  classDef default fill:#CCEFE9`);
    expect(readDefaultStyle(out)).toEqual(TEAL);
    expect(writeDefaultStyle(out, {})).toBe(source);
  });
});

describe("linkStyle", () => {
  it("adds, updates and removes the edge's line", () => {
    const out = writeLinkStyle(SOURCE, 1, { stroke: "#0F766E" });
    expect(out).toBe(`${SOURCE}\n  linkStyle 1 stroke:#0F766E`);
    expect(readLinkStyle(out, 1)).toEqual({ stroke: "#0F766E" });
    expect(readLinkStyle(out, 0)).toEqual({});
    expect(writeLinkStyle(out, 1, {})).toBe(SOURCE);
  });

  it("never rewrites a line shared with other edges or the default, but overrides it", () => {
    const source = lines(
      SOURCE,
      "  linkStyle default stroke:#111111",
      "  linkStyle 0,1 stroke:#222222,stroke-width:3px",
    );
    const out = writeLinkStyle(source, 1, { stroke: "#333333" });
    expect(out).toBe(`${source}\n  linkStyle 1 stroke:#333333,stroke-width:3px`);
    expect(writeLinkStyle(out, 1, {})).toBe(source);
  });

  it("keeps an interpolation and other properties on the edge's own line", () => {
    const source = lines(SOURCE, "  linkStyle 0 interpolate basis stroke:#111111,stroke-width:3px");
    const out = writeLinkStyle(source, 0, { stroke: "#333333" });
    expect(out).toBe(source.replace("#111111", "#333333"));
    expect(writeLinkStyle(source, 0, {})).toBe(source.replace("stroke:#111111,", ""));
  });
});

describe("sameDrawing", () => {
  it("ignores style lines only", () => {
    expect(sameDrawing(SOURCE, writeLinkStyle(SOURCE, 0, { stroke: "#333333" }))).toBe(true);
    expect(sameDrawing(SOURCE, writeNodeStyle(SOURCE, "API", TEAL))).toBe(true);
    expect(sameDrawing(SOURCE, `${SOURCE}\n  A --> B`)).toBe(false);
  });
});
