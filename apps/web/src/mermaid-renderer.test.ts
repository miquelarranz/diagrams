import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_EDGES, MAX_TEXT_SIZE, RENDER_TIMEOUT_MS, renderMermaid } from "./mermaid-renderer";
import { sanitizeSvg } from "./sanitize-svg";

const mermaid = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
  detectType: vi.fn(() => "mindmap"),
  parse: vi.fn(),
  mermaidAPI: { getDiagramFromText: vi.fn() },
}));
vi.mock("mermaid", () => ({ default: mermaid }));

const SVG = (id: string, inner = '<g class="node"><text>A</text></g>') =>
  `<svg id="${id}" width="100%" style="max-width: 120px; background-color: white;" viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg"><style>#${id}{fill:red;}</style>${inner}</svg>`;

beforeEach(() => {
  mermaid.parse.mockReset();
  mermaid.parse.mockResolvedValue({ config: {} });
  mermaid.render.mockReset();
  mermaid.render.mockImplementation(async (id: string) => ({ svg: SVG(id) }));
});

describe("renderMermaid", () => {
  it("configures mermaid strictly and keeps a source from loosening it", async () => {
    await renderMermaid("flowchart TD\nA-->B");
    const config = mermaid.initialize.mock.calls[0]?.[0];
    expect(config).toMatchObject({
      startOnLoad: false,
      securityLevel: "strict",
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      maxTextSize: MAX_TEXT_SIZE,
      maxEdges: MAX_EDGES,
      suppressErrorRendering: true,
    });
    expect(config.secure).toEqual(
      expect.arrayContaining(["secure", "securityLevel", "maxTextSize", "maxEdges", "htmlLabels"]),
    );
  });

  it("returns a sanitised SVG with its style sheet and a size in pixels", async () => {
    mermaid.render.mockImplementation(async (id: string) => ({
      svg: SVG(id, '<script>alert(1)</script><a href="https://evil.example"><text>x</text></a>'),
    }));
    const svg = await renderMermaid("flowchart TD\nA-->B");
    expect(svg).toContain("<style");
    expect(svg).toMatch(/width="120"/);
    expect(svg).toMatch(/height="80"/);
    expect(svg).not.toMatch(/max-width|alert|evil/);
    expect(new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")).toBe(
      null,
    );
  });

  it("keeps the spaces between words for apps that would drop them, through sanitising", async () => {
    mermaid.render.mockImplementation(async (id: string) => ({
      svg: SVG(
        id,
        "<text><tspan><tspan>Start</tspan><tspan> here</tspan></tspan></text><text>Do it </text>",
      ),
    }));
    const svg = await renderMermaid("flowchart TD\nA-->B");
    expect(svg).toContain('<text xml:space="preserve">');
    // Plain text keeps its spaces anyway; preserving its trailing one would move it.
    expect(svg).toContain("<text>Do it </text>");
    // The preview puts it through the sanitiser again.
    const shown = sanitizeSvg(svg, { keepStyle: true }) as DocumentFragment;
    expect(shown.querySelector("text")?.getAttribute("xml:space")).toBe("preserve");
  });

  it("draws each diagram under its own id and leaves nothing behind in the page", async () => {
    await renderMermaid("flowchart TD\nA-->B");
    await renderMermaid("flowchart TD\nA-->B");
    const [first, second] = mermaid.render.mock.calls;
    expect(first?.[0]).not.toBe(second?.[0]);
    expect(document.body.childElementCount).toBe(0);
  });

  it("passes the parser's message on, with the line", async () => {
    mermaid.render.mockRejectedValue(new Error("Parse error on line 3:\n...\nExpecting 'SPACE'"));
    await expect(renderMermaid("x")).rejects.toThrow(/Parse error on line 3:/);
    mermaid.render.mockRejectedValue(
      Object.assign(new Error("Lexical error"), { hash: { loc: { first_line: 4 } } }),
    );
    await expect(renderMermaid("x")).rejects.toThrow("Line 4: Lexical error");
    expect(document.body.childElementCount).toBe(0);
  });

  it("says why a picture did not load", async () => {
    mermaid.render.mockRejectedValue(
      new DOMException("The source image cannot be decoded.", "EncodingError"),
    );
    await expect(renderMermaid("x")).rejects.toThrow(/other sites are blocked/);
  });

  it("refuses a source over the size limit without drawing it", async () => {
    await expect(renderMermaid("a".repeat(MAX_TEXT_SIZE + 1))).rejects.toThrow(/too large/);
    expect(mermaid.render).not.toHaveBeenCalled();
  });

  it("refuses what would freeze the page without drawing it", async () => {
    const source = `mindmap\n root\n${"  n\n".repeat(3000)}`;
    await expect(renderMermaid(source)).rejects.toThrow(/too large/i);
    expect(mermaid.render).not.toHaveBeenCalled();
  });

  it("gives up on a render that does not finish", async () => {
    vi.useFakeTimers();
    try {
      mermaid.render.mockReturnValue(new Promise(() => {}));
      const result = expect(renderMermaid("flowchart TD")).rejects.toThrow(/took longer/);
      await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS + 1);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not draw a source that was replaced before its turn", async () => {
    const ctl = new AbortController();
    ctl.abort();
    await expect(renderMermaid("flowchart TD", ctl.signal)).rejects.toThrow();
    expect(mermaid.render).not.toHaveBeenCalled();
  });
});

describe("renderMermaid with a theme", () => {
  const theme = '%%{init: {"theme":"base","themeVariables":{"primaryColor":"#111"}}}%%';
  /** The configuration in force when the diagram is drawn. */
  const drawnWith = async (source: string, preamble?: string) => {
    let config: Record<string, unknown> | undefined;
    mermaid.render.mockImplementation(async (id: string) => {
      config = mermaid.initialize.mock.calls.at(-1)?.[0];
      return { svg: SVG(id) };
    });
    await renderMermaid(source, undefined, preamble);
    return config;
  };

  it("draws with the theme, keeping the strict settings", async () => {
    expect(await drawnWith("flowchart TD\nA-->B", theme)).toMatchObject({
      theme: "base",
      themeVariables: { primaryColor: "#111" },
      securityLevel: "strict",
      htmlLabels: false,
    });
    expect(mermaid.render.mock.calls[0]?.[1]).toBe("flowchart TD\nA-->B");
  });

  it("lets a directive or front matter of the source beat the theme", async () => {
    mermaid.parse.mockResolvedValue({ config: { themeVariables: { primaryColor: "#999" } } });
    expect(await drawnWith("x", theme)).toMatchObject({
      themeVariables: { primaryColor: "#999" },
    });
  });

  it("keeps the source from replacing the CSS composed from the theme's and its own", async () => {
    const theme = '%%{init: {"themeCSS": ".a { fill: red; }"}}%%';
    mermaid.parse.mockResolvedValue({ config: { themeCSS: ".b { fill: blue; }" } });
    await renderMermaid("flowchart TD\nA-->B", undefined, theme);
    const config = mermaid.initialize.mock.calls.at(-1)?.[0];
    expect(config.themeCSS).toBe(".a { fill: red; }\n.b { fill: blue; }");
    expect(config.secure).toContain("themeCSS");
    // Only for that drawing.
    await renderMermaid("flowchart TD\nA-->B");
    expect(mermaid.initialize.mock.calls.at(-1)?.[0].secure).not.toContain("themeCSS");
  });

  it("leaves no theme behind for the next drawing", async () => {
    await drawnWith("x", theme);
    const plain = await drawnWith("x");
    expect(plain).not.toHaveProperty("theme");
    expect(plain).not.toHaveProperty("themeVariables");
  });

  it("does not let another drawing's theme in while one is being drawn", async () => {
    const seen: unknown[] = [];
    mermaid.render.mockImplementation(async (id: string) => {
      await new Promise((r) => setTimeout(r, 5));
      seen.push(mermaid.initialize.mock.calls.at(-1)?.[0].theme);
      return { svg: SVG(id) };
    });
    await Promise.all([renderMermaid("x", undefined, theme), renderMermaid("x")]);
    expect(seen).toEqual(["base", undefined]);
  });

  it("paints the theme's background, which mermaid does not", async () => {
    const dark = '%%{init: {"themeVariables":{"background":"#003153"}}}%%';
    expect(await renderMermaid("x", undefined, dark)).toMatch(/background-color: rgb\(0, 49, 83\)/);
  });

  it("draws the background as a shape too, for apps that ignore the root's CSS", async () => {
    mermaid.render.mockImplementation(async (id: string) => ({
      svg: SVG(id).replace('viewBox="0 0 120 80"', 'viewBox="-8 -4 120 80"'),
    }));
    const dark = '%%{init: {"themeVariables":{"background":"#003153"}}}%%';
    const out = await renderMermaid("x", undefined, dark);
    const svg = new DOMParser().parseFromString(out, "image/svg+xml").documentElement;
    const back = svg.firstElementChild as SVGElement;
    expect(back.tagName).toBe("rect");
    expect(["x", "y", "width", "height"].map((a) => back.getAttribute(a))).toEqual([
      "-8",
      "-4",
      "120",
      "80",
    ]);
    expect(back.getAttribute("style")).toContain("fill: rgb(0, 49, 83)");
    // A click on empty space must not count as a click on a shape.
    expect(back.getAttribute("style")).toContain("pointer-events: none");
  });

  it("adds no background shape without a theme background", async () => {
    mermaid.render.mockImplementation(async (id: string) => ({
      svg: SVG(id).replace(" background-color: white;", ""),
    }));
    expect(await renderMermaid("x")).not.toContain("<rect");
  });

  it("refuses a broken theme with a message, without drawing", async () => {
    await expect(renderMermaid("x", undefined, "%%{init: {oops}}%%")).rejects.toThrow(/Theme/);
    expect(mermaid.render).not.toHaveBeenCalled();
  });
});

describe("edge numbers", () => {
  const edges =
    '<path data-edge="true" data-id="e1"/><path data-edge="true" data-id="L_A_B_0"/><g class="label" data-id="L_A_B_0"><text>x</text></g>';
  const db = {
    getEdges: () => [
      { id: "L_A_B_0", start: "A", end: "B" },
      { id: "e1", start: "B", end: "C" },
    ],
    getVertices: () => new Map([["A", { text: "Web app" }]]),
  };

  beforeEach(() => mermaid.detectType.mockReturnValue("flowchart-v2"));
  afterEach(() => mermaid.detectType.mockReturnValue("mindmap"));

  it("marks a flowchart's edges and labels with their place in the source", async () => {
    mermaid.render.mockImplementation(async (id: string) => ({ svg: SVG(id, edges) }));
    mermaid.mermaidAPI.getDiagramFromText.mockResolvedValue({ type: "flowchart-v2", db });
    const svg = await renderMermaid("flowchart TD\nA-->B");
    const host = document.createElement("div");
    host.innerHTML = svg;
    const marked = [...host.querySelectorAll("[data-link-index]")].map((e) => [
      e.getAttribute("data-link-index"),
      e.getAttribute("data-link-label"),
    ]);
    expect(marked).toEqual([
      ["1", "B → C"],
      ["0", "Web app → B"],
      ["0", "Web app → B"],
    ]);
  });

  it("draws without numbers when the diagram cannot be read back", async () => {
    mermaid.render.mockImplementation(async (id: string) => ({ svg: SVG(id, edges) }));
    mermaid.mermaidAPI.getDiagramFromText.mockRejectedValue(new Error("no"));
    expect(await renderMermaid("flowchart TD\nA-->B")).not.toContain("data-link-index");
  });
});
