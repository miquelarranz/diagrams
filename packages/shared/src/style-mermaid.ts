import { PLANTUML_STYLE_SETTINGS, type Style, type StyleFont, styleSchema } from "./style";
import { tint } from "./style-plantuml";

/**
 * The visual style as Mermaid theme text: a marked `%%{init}%%` directive with `themeVariables`
 * for what Mermaid has variables for, and `themeCSS` for the shapes and the per-type colours.
 */

export const MERMAID_BLOCK_START = "%% visual style start";
export const MERMAID_BLOCK_END = "%% visual style end";

/** Mermaid's own look, shown where nothing is set; the flow settings style flowchart nodes. */
const LOOK: Partial<Record<keyof Style, { default?: string | number | boolean; label?: string }>> =
  {
    textColor: { default: "#28253D" },
    accent: { default: "#28253D" },
    lineColor: { default: "#000000" },
    cornerRadius: { default: 0 },
    lineThickness: { default: 2 },
    shadows: { default: true },
    flowFill: { default: "#FFFFFF", label: "Node fill" },
    flowBorder: { default: "#28253D", label: "Node border" },
    flowText: { default: "#28253D", label: "Node text" },
    sequenceFill: { default: "#FFFFFF" },
    sequenceBorder: { default: "#28253D" },
    sequenceText: { default: "#28253D" },
  };

export const MERMAID_STYLE_SETTINGS = PLANTUML_STYLE_SETTINGS.map((s) => ({
  ...s,
  ...LOOK[s.key],
})) as unknown as typeof PLANTUML_STYLE_SETTINGS;

/** The reader's machine may lack the DejaVu fonts, so each has a stand-in of its kind. */
const FONTS: Record<StyleFont, string> = {
  "DejaVu Sans": '"DejaVu Sans", Verdana, sans-serif',
  "DejaVu Serif": '"DejaVu Serif", Georgia, serif',
  "DejaVu Sans Mono": '"DejaVu Sans Mono", Menlo, monospace',
};

type Json = Record<string, unknown>;

/** The theme variables each shared setting writes. The first one is the one read back. */
const VARIABLES = {
  background: ["background", "edgeLabelBackground"],
  textColor: [
    "primaryTextColor",
    "textColor",
    "nodeTextColor",
    "titleColor",
    "actorTextColor",
    "signalTextColor",
    "labelTextColor",
    "loopTextColor",
  ],
  accent: ["primaryBorderColor", "nodeBorder", "actorBorder", "borderColorArray"],
  accentFill: ["primaryColor", "mainBkg", "actorBkg", "bkgColorArray"],
  lineColor: ["lineColor", "defaultLinkColor", "arrowheadColor", "signalColor", "actorLineColor"],
  font: ["fontFamily"],
  fontSize: ["fontSize"],
} as const;

/** Outlines of boxes, in every diagram type that has them. */
const BOXES = [".node rect", ".cluster rect", "rect.actor", "rect.note"];
const SHAPES = [
  ...BOXES,
  ".node circle",
  ".node ellipse",
  ".node polygon",
  ".node .outer-path",
  // Cylinders and the like: Mermaid sets theirs more specifically.
  ".node path.basic.label-container.outer-path",
  ".node .label-container path",
  // A hand-drawn shape is two paths, the hatching that fills it then its outline; inner lines
  // (subroutine, cylinder) are a path on their own. Not every shape wraps them in a container.
  ".rough-node path:nth-child(2)",
  ".rough-node path:only-child",
];
const LINES = [
  ".edge-thickness-normal",
  ".relationshipLine",
  ".transition",
  ".actor-line",
  ".actor-man line",
  ".actor-man circle",
  ".messageLine0",
  ".messageLine1",
  ".loopLine",
];

/** Only flowchart nodes have `-flowchart-` in their id; hand-drawn ones are `.rough-node`. */
const flow = (node: ".node" | ".rough-node", ...parts: string[]) =>
  parts.map((p) => `${node}[id*="-flowchart-"] ${p}`).join(", ");
const FLOW_SHAPES = flow(
  ".node",
  "rect.label-container",
  "polygon",
  "circle",
  "ellipse",
  "path.label-container",
  ".label-container path",
  ".outer-path",
);
const ROUGH_FILL = flow(".rough-node", "path:first-child:not(:only-child)");
const ROUGH_LINES = flow(".rough-node", "path:nth-child(2)", "path:only-child");
const FLOW_TEXT = [".node" as const, ".rough-node" as const]
  .map((node) => flow(node, ".label", ".label text", ".label tspan"))
  .join(", ");

// A hand-drawn fill is hatching, drawn with strokes.
const flowFill = (v: string) => `${FLOW_SHAPES} { fill: ${v}; } ${ROUGH_FILL} { stroke: ${v}; }`;
const flowBorder = (v: string) =>
  `${FLOW_SHAPES} { stroke: ${v}; } ${ROUGH_LINES} { stroke: ${v}; }`;
const flowText = (v: string) => `${FLOW_TEXT} { fill: ${v}; color: ${v}; }`;

/**
 * The CSS of each setting that has no variable, in the order written: a later rule wins, so
 * `flow` goes after `component` (which also means flowchart nodes, Mermaid's closest to it).
 */
const RULES: { [K in keyof Style]?: (value: NonNullable<Style[K]>) => string } = {
  cornerRadius: (v) => `${BOXES.join(", ")} { rx: ${v}px; ry: ${v}px; }`,
  lineThickness: (v) => `${[...SHAPES, ...LINES].join(", ")} { stroke-width: ${v}px; }`,
  // Mermaid's own look has shadows with more specific selectors.
  shadows: (v) =>
    `${SHAPES.join(", ")} { filter: ${v ? "drop-shadow(2px 3px 3px rgba(0, 0, 0, 0.35))" : "none"} !important; }`,
  componentFill: flowFill,
  componentBorder: flowBorder,
  componentText: flowText,
  // Sequence actors carry inline styles (Mermaid's palettes), so these have to insist.
  sequenceFill: (v) => `rect.actor, .actor-man circle { fill: ${v} !important; }`,
  sequenceBorder: (v) =>
    `rect.actor, .actor-man circle, .actor-man line { stroke: ${v} !important; }`,
  sequenceText: (v) => `text.actor, text.actor tspan { fill: ${v} !important; }`,
  flowFill,
  flowBorder,
  flowText,
};

/** Each rule is one line that ends by saying what it is, which is how it is read back. */
const TAG = /\/\*(\w+)=([^*]*)\*\/$/;

function isObject(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function configFor(style: Style): Json {
  const values = styleSchema.parse(style);
  const variables: Json = {};
  const set = (keys: readonly string[], value: unknown) => {
    for (const key of keys) variables[key] = key.endsWith("Array") ? [value] : value;
  };
  if (values.background) set(VARIABLES.background, values.background);
  if (values.textColor) set(VARIABLES.textColor, values.textColor);
  if (values.accent) {
    set(VARIABLES.accent, values.accent);
    set(VARIABLES.accentFill, tint(values.accent));
  }
  if (values.lineColor) set(VARIABLES.lineColor, values.lineColor);
  if (values.font) set(VARIABLES.font, FONTS[values.font]);
  if (values.fontSize) set(VARIABLES.fontSize, `${values.fontSize}px`);

  const css = (Object.keys(RULES) as (keyof Style)[]).flatMap((key) => {
    const value = values[key];
    if (value === undefined) return [];
    const rule = RULES[key] as (v: unknown) => string;
    return [`${rule(value)} /*${key}=${value}*/`];
  });
  return {
    ...(Object.keys(variables).length > 0 && { themeVariables: variables }),
    // Sequence diagrams measure and write their text with these, not with the variables.
    ...(values.font && { fontFamily: FONTS[values.font] }),
    ...(values.fontSize && { fontSize: values.fontSize }),
    ...(css.length > 0 && { themeCSS: css.join("\n") }),
  };
}

const directive = (config: Json) => `%%{init: ${JSON.stringify(config, null, 2)}}%%`;

/**
 * The theme text for a style and the text kept by `parseMermaidPreamble`. The block goes last, so
 * it wins over the kept text. Throws if the style is invalid.
 */
export function buildMermaidPreamble(style: Style, kept: string): string {
  const config = configFor(style);
  if (Object.keys(config).length === 0) return kept;
  const block = [MERMAID_BLOCK_START, directive(config), MERMAID_BLOCK_END].join("\n");
  return kept === "" ? block : `${kept}\n${block}`;
}

const DIRECTIVE = /%%\{\s*init(?:ialize)?\s*:([\s\S]*?)\}%%/g;

/** The object of one directive's arguments; undefined when it is not one. */
function readArgs(args: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(args.trim().replace(/'/g, '"'));
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The valid value of one setting, or undefined. */
function valid<K extends keyof Style>(key: K, value: unknown): Style[K] | undefined {
  const parsed = styleSchema.safeParse({ [key]: value });
  return parsed.success ? parsed.data[key] : undefined;
}

const SETTING_TYPES = new Map(PLANTUML_STYLE_SETTINGS.map((s) => [s.key as string, s.type]));

/** The settings a directive's variables and tagged rules hold. */
function readConfig(config: Json): Style {
  const style: Json = {};
  const add = (key: keyof Style, value: unknown) => {
    const ok = valid(key, value);
    if (ok !== undefined) style[key] = ok;
  };
  const variables = isObject(config.themeVariables) ? config.themeVariables : {};
  for (const key of ["background", "textColor", "accent", "lineColor"] as const) {
    add(key, variables[VARIABLES[key][0]]);
  }
  const family = String(variables.fontFamily ?? "");
  add("font", Object.entries(FONTS).find(([, stack]) => stack === family)?.[0]);
  const size = /^(\d+)px$/.exec(String(variables.fontSize ?? ""));
  if (size) add("fontSize", Number(size[1]));
  for (const line of String(config.themeCSS ?? "").split("\n")) {
    const [, key, raw] = TAG.exec(line) ?? [];
    const type = key === undefined ? undefined : SETTING_TYPES.get(key);
    if (type === undefined) continue;
    const value = type === "number" ? Number(raw) : type === "switch" ? raw === "true" : raw;
    add(key as keyof Style, value);
  }
  return style as Style;
}

/** What is left of a block's directive once the settings read from it are taken out. */
function leftover(config: Json, style: Style): Json {
  const written = configFor(style);
  const out: Json = { ...config };
  if (isObject(config.themeVariables)) {
    const mine = isObject(written.themeVariables) ? written.themeVariables : {};
    const rest = Object.entries(config.themeVariables).filter(([key]) => !(key in mine));
    out.themeVariables = rest.length > 0 ? Object.fromEntries(rest) : undefined;
  }
  if (typeof config.themeCSS === "string") {
    const mine = new Set(String(written.themeCSS ?? "").split("\n"));
    out.themeCSS =
      config.themeCSS
        .split("\n")
        .filter((l) => !mine.has(l))
        .join("\n") || undefined;
  }
  if ("fontFamily" in written) delete out.fontFamily;
  if ("fontSize" in written) delete out.fontSize;
  return JSON.parse(JSON.stringify(out));
}

/** The directives of a block's lines, or undefined when they hold anything else. */
function readBlock(lines: readonly string[]): Json[] | undefined {
  const configs: Json[] = [];
  let broken = false;
  const rest = lines.join("\n").replace(DIRECTIVE, (_, args: string) => {
    const config = readArgs(args);
    if (config) configs.push(config);
    else broken = true;
    return "";
  });
  return broken || rest.trim() !== "" ? undefined : configs;
}

/**
 * Reads theme text back into the style of its marked blocks and the text to keep. What a block
 * holds beyond the settings moves out of it; text outside the markers is left as it is.
 */
export function parseMermaidPreamble(preamble: string): { style: Style; kept: string } {
  const lines = preamble === "" ? [] : preamble.split("\n");
  const kept: string[] = [];
  let style: Style = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const end =
      line.trim() === MERMAID_BLOCK_START
        ? lines.findIndex((l, j) => j > i && l.trim() === MERMAID_BLOCK_END)
        : -1;
    const configs = end < 0 ? undefined : readBlock(lines.slice(i + 1, end));
    if (!configs) {
      kept.push(line);
      continue;
    }
    for (const config of configs) {
      const read = readConfig(config);
      style = { ...style, ...read };
      const rest = leftover(config, read);
      if (Object.keys(rest).length > 0) kept.push(...directive(rest).split("\n"));
    }
    i = end;
  }
  return { style, kept: kept.join("\n") };
}

/**
 * What a theme sets, as far as the pickers can show it: its own directives' variables, under its
 * marked blocks. For display only.
 */
export function mermaidThemeStyle(preamble: string): Style {
  const { style, kept } = parseMermaidPreamble(preamble);
  let under: Style = {};
  for (const [, args] of kept.matchAll(DIRECTIVE)) {
    under = { ...under, ...readConfig(readArgs(args as string) ?? {}) };
  }
  return { ...under, ...style };
}

/** The kind of per-type colour rule that each variable group speaks for. */
const COLOUR_RULES: Partial<Record<keyof typeof VARIABLES, string>> = {
  accentFill: "Fill",
  accent: "Border",
  textColor: "Text",
};

/**
 * A theme's configuration (styles included) without what a source sets for itself: the variables
 * that stand for the same thing, and the colour rules that would beat them.
 */
export function yieldToSource(theme: Json, own: Json): Json {
  const out: Json = { ...theme };
  const variables: Json = { ...(isObject(theme.themeVariables) ? theme.themeVariables : {}) };
  const mine = isObject(own.themeVariables) ? own.themeVariables : {};
  const rules = new Set<string>();
  for (const [name, keys] of Object.entries(VARIABLES) as [
    keyof typeof VARIABLES,
    readonly string[],
  ][]) {
    // The font and the size can also be set outside the variables.
    const top = keys[0] as string;
    const outside = (name === "font" || name === "fontSize") && own[top] !== undefined;
    if (!outside && !keys.some((k) => k in mine)) continue;
    for (const key of keys) delete variables[key];
    if (name === "font" || name === "fontSize") delete out[top];
    const rule = COLOUR_RULES[name];
    if (rule) rules.add(rule);
  }
  if (theme.themeVariables !== undefined) out.themeVariables = variables;
  if (typeof theme.themeCSS === "string") {
    out.themeCSS = theme.themeCSS
      .split("\n")
      .filter((line) => {
        const kind = /(Fill|Border|Text)$/.exec(TAG.exec(line)?.[1] ?? "")?.[1];
        return !kind || !rules.has(kind);
      })
      .join("\n");
  }
  return out;
}
