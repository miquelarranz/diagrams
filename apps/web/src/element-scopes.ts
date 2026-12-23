/** What the element popover offers for each kind of element, and where each choice is written. */
import {
  MERMAID_STYLE_SETTINGS,
  PLANTUML_STYLE_SETTINGS,
  type Style,
  type StyleSetting,
} from "@diagrams/shared";
import type { PopoverScope } from "./element-popover";
import type { ElementColors } from "./element-source";
import {
  type Paint,
  readDefaultStyle,
  readLinkStyle,
  readNodeStyle,
  writeDefaultStyle,
  writeLinkStyle,
  writeNodeStyle,
} from "./mermaid-source";

type Key = keyof Style;

const settingsOf =
  (settings: readonly unknown[]) =>
  (key: Key, label: string): StyleSetting<Key> => ({
    ...((settings as StyleSetting<Key>[]).find((s) => s.key === key) as StyleSetting<Key>),
    label,
  });
const plant = settingsOf(PLANTUML_STYLE_SETTINGS);
const mermaid = settingsOf(MERMAID_STYLE_SETTINGS);

const HEX = /^#?[0-9a-f]{6}$/i;
/** The colors the pickers can show; names like `red` stay in the source, unshown. */
const hex = (color: string | undefined) =>
  color && HEX.test(color) ? `#${color.replace("#", "").toUpperCase()}` : undefined;

const set = (style: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as Style;

/** Puts what changed between `before` and `next` into `values`, under each setting's field. */
function apply<V extends object>(
  values: V,
  fields: readonly (readonly [Key, keyof V])[],
  before: Style,
  next: Style,
  write: (value: string | number) => unknown = (v) => v,
): V {
  const out = { ...values };
  for (const [key, field] of fields) {
    if (next[key] === before[key]) continue;
    const value = next[key];
    if (value === undefined) delete out[field];
    else out[field] = write(value as string | number) as V[keyof V];
  }
  return out;
}

/** The diagram's style, for everything a group of settings covers. */
function diagramScope(
  label: string,
  rows: StyleSetting<Key>[],
  style: Style,
  base: Style,
  onStyle: (next: Style) => void,
): PopoverScope {
  const keys = rows.map((r) => r.key);
  return {
    value: "all",
    label,
    own: style,
    base,
    rows,
    swatches: keys[0],
    changed: keys.some((k) => k in style),
    onChange: onStyle,
    onReset: () =>
      onStyle(
        Object.fromEntries(
          Object.entries(style).filter(([k]) => !keys.includes(k as Key)),
        ) as Style,
      ),
    note: "Changes apply to this diagram",
  };
}

const COMPONENT = [
  ["componentFill", "fill"],
  ["componentBorder", "line"],
  ["componentText", "text"],
] as const;

/** A PlantUML component: its inline color, or every component through the diagram's style. */
export function componentScopes(
  /** Null when its source line cannot be found. */
  colors: ElementColors | null,
  onColors: (colors: ElementColors) => void,
  style: Style,
  base: Style,
  onStyle: (next: Style) => void,
): PopoverScope[] {
  if (colors === null) return [];
  const own = set(Object.fromEntries(COMPONENT.map(([key, c]) => [key, hex(colors[c])])));
  const rows = [
    plant("componentFill", "Fill"),
    plant("componentBorder", "Border"),
    plant("componentText", "Text"),
  ];
  return [
    {
      value: "element",
      label: "This element",
      own,
      base: { ...base, ...style },
      rows,
      swatches: "componentFill",
      changed: Object.keys(colors).length > 0,
      onChange: (next) => onColors(apply(colors, COMPONENT, own, next, (v) => String(v).slice(1))),
      onReset: () => onColors({}),
      note: "Colors on one element are written to the source",
    },
    diagramScope(
      "All components",
      [...rows, plant("cornerRadius", "All corners")],
      style,
      base,
      onStyle,
    ),
  ];
}

const NODE = [
  ["flowFill", "fill"],
  ["flowBorder", "stroke"],
  ["flowText", "color"],
  ["cornerRadius", "corners"],
] as const;

const shown = (paint: Paint) =>
  set({
    flowFill: hex(paint.fill),
    flowBorder: hex(paint.stroke),
    flowText: hex(paint.color),
    cornerRadius: paint.corners,
  });

function paintScope(
  source: string,
  onSource: (next: string) => void,
  read: (source: string) => Paint,
  write: (source: string, paint: Paint) => string,
  scope: Pick<PopoverScope, "value" | "label" | "base" | "note">,
): PopoverScope {
  const paint = read(source);
  const own = shown(paint);
  return {
    ...scope,
    own,
    rows: [
      mermaid("flowFill", "Fill"),
      mermaid("flowBorder", "Border"),
      mermaid("flowText", "Text"),
      mermaid("cornerRadius", "Corners"),
    ],
    swatches: "flowFill",
    changed: write(source, {}) !== source,
    onChange: (next) => onSource(write(source, apply(paint, NODE, own, next))),
    onReset: () => onSource(write(source, {})),
  };
}

/** What a flowchart node shows before any line styles it: flow settings, else component ones. */
const nodeBase = (look: Style) =>
  set({
    flowFill: look.flowFill ?? look.componentFill,
    flowBorder: look.flowBorder ?? look.componentBorder ?? look.accent,
    flowText: look.flowText ?? look.componentText ?? look.textColor,
    cornerRadius: look.cornerRadius,
  });

/** A flowchart node: its `style` line, or `classDef default` for every node. */
export function nodeScopes(
  source: string,
  id: string,
  /** The theme's values with the diagram's over them. */
  look: Style,
  onSource: (next: string) => void,
): PopoverScope[] {
  const base = nodeBase(look);
  return [
    paintScope(
      source,
      onSource,
      (s) => readNodeStyle(s, id),
      (s, paint) => writeNodeStyle(s, id, paint),
      {
        value: "element",
        label: "This element",
        base: { ...base, ...shown(readDefaultStyle(source)) },
        note: "Written to the source as a style line",
      },
    ),
    paintScope(source, onSource, readDefaultStyle, writeDefaultStyle, {
      value: "all",
      label: "All nodes",
      base,
      note: "Written to the source as a classDef line",
    }),
  ];
}

/** A flowchart edge: its line color, through `linkStyle`. */
export function edgeScopes(
  source: string,
  index: number,
  look: Style,
  onSource: (next: string) => void,
): PopoverScope[] {
  const paint = readLinkStyle(source, index);
  const own = set({ lineColor: hex(paint.stroke) });
  return [
    {
      value: "element",
      label: "This element",
      own,
      base: set({ lineColor: look.lineColor }),
      rows: [mermaid("lineColor", "Line color")],
      changed: writeLinkStyle(source, index, {}) !== source,
      onChange: (next) => onSource(writeLinkStyle(source, index, { stroke: next.lineColor })),
      onReset: () => onSource(writeLinkStyle(source, index, {})),
      note: "Written to the source as a linkStyle line",
    },
  ];
}

/** A sequence diagram has no colors for one participant: only the diagram's style, for all. */
export function participantScopes(
  style: Style,
  base: Style,
  onStyle: (next: Style) => void,
): PopoverScope[] {
  const rows = [
    mermaid("sequenceFill", "Fill"),
    mermaid("sequenceBorder", "Border"),
    mermaid("sequenceText", "Text"),
    mermaid("cornerRadius", "All corners"),
  ];
  return [diagramScope("All participants", rows, style, base, onStyle)];
}
