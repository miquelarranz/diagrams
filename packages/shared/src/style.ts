import { z } from "zod";

/** Fonts present in both renderer images (`Dockerfile` and `plantuml/plantuml-server`). */
export const STYLE_FONTS = ["DejaVu Sans", "DejaVu Serif", "DejaVu Sans Mono"] as const;
export type StyleFont = (typeof STYLE_FONTS)[number];

export type StyleGroup = "shared" | "component" | "sequence" | "flow";

/** A `skinparam` a setting writes. `tint` writes a light tint of the value instead of the value. */
export interface StyleParam {
  name: string;
  tint?: boolean;
  /** Other names PlantUML has for the same thing, recognised when reading. */
  aliases?: readonly string[];
}

interface Base<K extends string> {
  key: K;
  label: string;
  group: StyleGroup;
  params: readonly StyleParam[];
  /**
   * Whether a hand-written line naming the first param is read as this setting. Off where one such
   * line says much less than the setting would write.
   */
  adopt: boolean;
}

export type StyleSetting<K extends string = string> = Base<K> &
  (
    | { type: "color"; default: string }
    | { type: "font"; default: StyleFont; options: readonly StyleFont[] }
    | { type: "number"; default: number; min: number; max: number; step: number }
    | { type: "switch"; default: boolean }
  );

const color = <K extends string>(
  key: K,
  label: string,
  group: StyleGroup,
  value: string,
  params: readonly StyleParam[],
  adopt = true,
) => ({ key, label, group, type: "color" as const, default: value, params, adopt });

const range = <K extends string>(
  key: K,
  label: string,
  [min, max, step]: [number, number, number],
  value: number,
  params: readonly StyleParam[],
) => ({
  key,
  label,
  group: "shared" as const,
  type: "number" as const,
  default: value,
  min,
  max,
  step,
  params,
  adopt: true,
});

/** Elements that take the accent and the line thickness. */
const ELEMENTS = [
  "rectangle",
  "component",
  "interface",
  "node",
  "database",
  "cloud",
  "queue",
  "package",
  "frame",
  "folder",
  "artifact",
  "storage",
  "usecase",
  "actor",
  "participant",
  "boundary",
  "control",
  "entity",
  "collections",
  "activity",
] as const;

/** Fill, border and text colour for one diagram type; the first element's names are the adopted ones. */
const typeColors = <G extends "component" | "sequence" | "flow">(
  group: G,
  label: string,
  elements: readonly { prefix: string; alias?: string }[],
) => {
  const params = (suffix: string): StyleParam[] =>
    elements.map(({ prefix, alias }) => ({
      name: `${prefix}${suffix}`,
      ...(alias && { aliases: [`${alias}${suffix}`] }),
    }));
  return [
    color(`${group}Fill`, `${label} fill`, group, "#F1F1F1", params("BackgroundColor")),
    color(`${group}Border`, `${label} border`, group, "#181818", params("BorderColor")),
    color(`${group}Text`, `${label} text`, group, "#000000", params("FontColor")),
  ] as const;
};

/**
 * The PlantUML style settings, in the order their lines are written: a later line wins, so the
 * per-type settings come after the shared ones. Data only; `style-plantuml.ts` reads and writes it.
 */
export const PLANTUML_STYLE_SETTINGS = [
  color("background", "Background", "shared", "#FFFFFF", [{ name: "backgroundColor" }]),
  color("textColor", "Text color", "shared", "#000000", [{ name: "defaultFontColor" }]),
  // The first param is what marks an accent in a block, so no other setting may write it.
  color(
    "accent",
    "Accent",
    "shared",
    "#181818",
    [
      ...ELEMENTS.flatMap((e) => [
        { name: `${e}BorderColor` },
        { name: `${e}BackgroundColor`, tint: true },
      ]),
      { name: "activityDiamondBorderColor" },
      { name: "activityDiamondBackgroundColor", tint: true },
      { name: "sequenceGroupBorderColor" },
    ],
    false,
  ),
  color("lineColor", "Lines and arrows", "shared", "#181818", [
    { name: "ArrowColor" },
    { name: "sequenceLifeLineBorderColor" },
  ]),
  {
    key: "font",
    label: "Font",
    group: "shared",
    type: "font",
    default: "DejaVu Sans",
    options: STYLE_FONTS,
    params: [{ name: "defaultFontName" }],
    adopt: true,
  },
  range("fontSize", "Font size", [8, 24, 1], 14, [{ name: "defaultFontSize" }]),
  range("cornerRadius", "Corner roundness", [0, 30, 1], 5, [{ name: "roundCorner" }]),
  range("lineThickness", "Line thickness", [0.5, 4, 0.5], 1, [
    { name: "ArrowThickness" },
    ...ELEMENTS.map((e) => ({ name: `${e}BorderThickness` })),
    { name: "sequenceGroupBorderThickness" },
  ]),
  {
    key: "shadows",
    label: "Shadows",
    group: "shared",
    type: "switch",
    default: false,
    params: [{ name: "shadowing" }],
    adopt: true,
  },
  ...typeColors("component", "Component", [{ prefix: "component" }, { prefix: "interface" }]),
  // `database` and `queue` are left out: their names would also restyle component diagrams.
  ...typeColors("sequence", "Participant", [
    { prefix: "participant", alias: "sequenceParticipant" },
    { prefix: "sequenceActor" },
  ]),
  ...typeColors("flow", "Activity", [{ prefix: "activity" }, { prefix: "activityDiamond" }]),
] as const satisfies readonly StyleSetting[];

type Listed = (typeof PLANTUML_STYLE_SETTINGS)[number];
type ValueOf<T extends StyleSetting["type"]> = {
  color: string;
  font: StyleFont;
  number: number;
  switch: boolean;
}[T];

/** The settings that are set; anything absent is left to the theme below or to PlantUML. */
export type Style = { [S in Listed as S["key"]]?: ValueOf<S["type"]> };

function valueSchema(setting: StyleSetting): z.ZodType {
  switch (setting.type) {
    case "color":
      return z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected a #RRGGBB color");
    case "font":
      return z.enum(STYLE_FONTS);
    case "number": {
      const n = z.number().min(setting.min).max(setting.max);
      return Number.isInteger(setting.step) ? n.int() : n;
    }
    case "switch":
      return z.boolean();
  }
}

export const styleSchema = z.strictObject(
  Object.fromEntries(PLANTUML_STYLE_SETTINGS.map((s) => [s.key, valueSchema(s).optional()])),
) as unknown as z.ZodType<Style>;
