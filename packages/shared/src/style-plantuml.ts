import { PLANTUML_STYLE_SETTINGS, type Style, type StyleSetting, styleSchema } from "./style";

export const STYLE_BLOCK_START = "' visual style start";
export const STYLE_BLOCK_END = "' visual style end";

/** How much white goes into the accent to make the fill. */
const TINT = 0.88;

export const tint = (hex: string) =>
  `#${[1, 3, 5]
    .map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16);
      return Math.round(c + (255 - c) * TINT)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")
    .toUpperCase()}`;

const SETTINGS: readonly StyleSetting[] = PLANTUML_STYLE_SETTINGS;

function writtenValue(setting: StyleSetting, value: unknown, tinted?: boolean): string {
  if (tinted) return tint(String(value));
  return setting.type === "font" ? `"${value}"` : String(value);
}

function styleLines(style: Style): string[] {
  const values: Record<string, unknown> = styleSchema.parse(style);
  return SETTINGS.flatMap((setting) => {
    const value = values[setting.key];
    if (value === undefined) return [];
    return setting.params.map((p) => `skinparam ${p.name} ${writtenValue(setting, value, p.tint)}`);
  });
}

/** The marked block of `skinparam` lines for a style; empty for an empty style. Throws if invalid. */
export function styleToBlock(style: Style): string {
  const lines = styleLines(style);
  return lines.length === 0 ? "" : [STYLE_BLOCK_START, ...lines, STYLE_BLOCK_END].join("\n");
}

/**
 * The preamble for a style and the text kept by `parsePreamble`. The block goes last, so it wins
 * over the kept text. The result can exceed `MAX_PREAMBLE_LENGTH`: validate it before saving.
 */
export function buildPreamble(style: Style, kept: string): string {
  const block = styleToBlock(style);
  if (block === "") return kept;
  return kept === "" ? block : `${kept}\n${block}`;
}

const SKINPARAM = /^\s*skinparam\s+(\w+)\s+(.+?)\s*$/i;

/** Lower-cased param name (PlantUML ignores case) to the setting that reads it. */
const READERS = new Map(
  SETTINGS.filter((s) => s.adopt).flatMap((setting) => {
    const [first] = setting.params;
    const names = first ? [first.name, ...(first.aliases ?? [])] : [];
    return names.map((n) => [n.toLowerCase(), setting] as const);
  }),
);

const ACCENT = SETTINGS.find((s) => s.key === "accent") as StyleSetting;
const ACCENT_PARAMS = new Map(ACCENT.params.map((p) => [p.name.toLowerCase(), p]));
const ACCENT_MARKER = ACCENT.params[0]?.name.toLowerCase();

/** The value a line gives a setting, or undefined when the setting cannot hold it. */
function readValue(setting: StyleSetting, raw: string): unknown {
  let value: unknown = raw;
  if (setting.type === "number") {
    value = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : undefined;
  } else if (setting.type === "switch") {
    value = { true: true, false: false }[raw.toLowerCase()];
  } else if (setting.type === "font") {
    const name = raw.replace(/^"(.*)"$/, "$1").toLowerCase();
    value = setting.options.find((f) => f.toLowerCase() === name);
  }
  if (value === undefined) return undefined;
  return styleSchema.safeParse({ [setting.key]: value }).success ? value : undefined;
}

interface Line {
  text: string;
  block?: number;
}

/** Splits the preamble into lines, noting which are inside a marked block and dropping the markers. */
function splitBlocks(preamble: string): Line[] {
  const all = preamble === "" ? [] : preamble.split("\n");
  const lines: Line[] = [];
  let block: number | undefined;
  for (const [i, text] of all.entries()) {
    const trimmed = text.trim();
    if (
      block === undefined &&
      trimmed === STYLE_BLOCK_START &&
      all.slice(i + 1).some((l) => l.trim() === STYLE_BLOCK_END)
    ) {
      block = i;
    } else if (block !== undefined && trimmed === STYLE_BLOCK_END) {
      block = undefined;
    } else {
      lines.push({ text, block });
    }
  }
  return lines;
}

const OPENS =
  /^(!((unquoted|final|export)\s+)*(procedure|function)|!(if|ifdef|ifndef|while|foreach|definelong|startsub)|<style>)(?![a-z])/i;
const CLOSES =
  /^(!(endif|endwhile|endfor|endprocedure|endfunction|enddefinelong|endsub)\b|<\/style>|\})/i;

/**
 * First line of a multi-line piece of diagram text; the one-line forms (`title X`, `note left : x`,
 * `note "x" as N`) open nothing.
 */
const TEXT_OPENS = [
  /^(title|caption)$/i,
  /^((left|right|center)\s+)?(header|footer)$/i,
  /^legend(\s+(top|bottom|left|right|center))*$/i,
  // A single colon starts a one-line note's text; `A::member` does not.
  /^[hr]?note\b(?!.*(?<!:):(?!:))(?!.*")/i,
];
const textEnd = (line: string) => {
  const kind = /\b(title|caption|header|footer|legend|[hr]?note)\b/i.exec(line)?.[1];
  return new RegExp(`^end\\s*${kind}$`, "i");
};

/** Tells, line by line, whether a line is top level: not in braces, a comment, text or a conditional. */
function topLevelTracker(): (text: string) => boolean {
  let depth = 0;
  // Inside braces or `<style>`, `note`, `title`... are selectors, not the start of a text block.
  let braces = 0;
  let style = false;
  let comment = false;
  let until: RegExp | undefined;
  return (text) => {
    const line = text.trim();
    if (comment) {
      comment = !line.includes("'/");
      return false;
    }
    if (until) {
      if (until.test(line)) until = undefined;
      return false;
    }
    if (line.startsWith("/'")) {
      comment = !line.includes("'/");
      return false;
    }
    if (line.startsWith("'")) return false;
    if (!style && braces === 0 && TEXT_OPENS.some((r) => r.test(line))) {
      until = textEnd(line);
      return false;
    }
    const top = depth === 0;
    if (/^<\/?style>/i.test(line)) style = !/<\/style>/i.test(line);
    if (line === "}") braces = Math.max(0, braces - 1);
    else if (line.endsWith("{")) braces++;
    if (CLOSES.test(line)) depth = Math.max(0, depth - 1);
    // A one-line `!function f() !return x` has no body to close.
    else if (line.endsWith("{") || (OPENS.test(line) && !/\s!return\b/.test(line))) depth++;
    return top;
  };
}

/**
 * Reads a preamble back into a style and the text to keep. Lines in the marked block and plain
 * top-level `skinparam` lines outside it are read in order, a later one winning. Everything else is
 * kept as it was.
 */
export function parsePreamble(preamble: string): { style: Style; kept: string } {
  const lines = splitBlocks(preamble);
  const isTopLevel = topLevelTracker();
  const matches = lines.map((line) => {
    const top = isTopLevel(line.text);
    const m = line.block !== undefined || top ? SKINPARAM.exec(line.text) : null;
    return m ? { name: (m[1] as string).toLowerCase(), raw: m[2] as string } : null;
  });

  /** Accent colour of each block that has one. */
  const accents = new Map<number, string>();
  lines.forEach(({ block }, i) => {
    const m = matches[i];
    if (block !== undefined && m && m.name === ACCENT_MARKER) {
      const value = readValue(ACCENT, m.raw);
      if (value !== undefined) accents.set(block, value as string);
    }
  });

  const values = new Map<string, unknown>();
  const read = new Set<number>();
  const accentSeen = new Set<string>();
  lines.forEach(({ block }, i) => {
    const m = matches[i];
    if (!m) return;
    const setting = READERS.get(m.name);
    const accent = block === undefined ? undefined : accents.get(block);
    const param = ACCENT_PARAMS.get(m.name);
    const id = `${block} ${m.name}`;
    // The first line a block has for an accent param is the accent's; a second one is per type.
    if (accent && param && !accentSeen.has(id)) {
      accentSeen.add(id);
      if (m.raw.toUpperCase() === writtenValue(ACCENT, accent, param.tint).toUpperCase()) {
        values.set(ACCENT.key, accent);
        if (setting) values.delete(setting.key);
        read.add(i);
        return;
      }
    }
    if (!setting) return;
    const value = readValue(setting, m.raw);
    if (value === undefined) return;
    values.set(setting.key, value);
    read.add(i);
  });

  const style = Object.fromEntries(values) as Style;
  // The other lines a setting writes (sequence actors, borders' thickness...) come back from it.
  const generated = new Set(styleLines(style).map((l) => l.toLowerCase()));
  const kept = lines
    .filter(({ text, block }, i) => {
      if (read.has(i)) return false;
      return block === undefined || !generated.has(text.trim().toLowerCase());
    })
    .map((l) => l.text)
    .join("\n");
  return { style, kept };
}
