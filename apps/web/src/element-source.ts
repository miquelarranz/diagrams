/**
 * Finds the source line of an element clicked in the preview and reads or writes its inline color
 * (`[API] #DCE8FF;line:2563EB;text:1E3A8A`). Only components and interfaces are handled.
 */

/** Colors as PlantUML writes them, without the `#`: a hex value or a color name. */
export interface ElementColors {
  fill?: string;
  line?: string;
  text?: string;
}

export interface ElementRef {
  /** The element's name in the SVG: its alias, or `Package.alias`. */
  name: string;
  /** The SVG's `data-source-line`. */
  sourceLine: number | undefined;
  /** The source the SVG was rendered from, which `sourceLine` counts in. */
  rendered: string;
}

export type Located =
  | {
      kind: "component";
      /** Index of the declaration, or of the link that first mentions an undeclared element. */
      line: number;
      declared: boolean;
      interface: boolean;
      name: string;
    }
  | { kind: "unsupported" }
  | { kind: "missing" };

type Component = Extract<Located, { kind: "component" }>;

const KEYWORDS =
  "component|interface|actor|agent|artifact|boundary|card|circle|class|cloud|collections|control|database|entity|file|folder|frame|hexagon|label|node|object|package|participant|person|queue|rectangle|stack|storage|usecase";
const REF = String.raw`(?:"[^"]*"|\[[^\]]*\]|\(\)\s*(?:"[^"]*"|[^\s#{\[<"]+)|[^\s#{\[<"()]+)`;
const COLOR = String.raw`#[^\s{\[]+`;
const LINK = String.raw`\[\[.*?\]\]`;
/** A whole line that declares one element: keyword, name, `as`, stereotypes, color, body opener. */
const DECLARATION = new RegExp(
  String.raw`^\s*(?:(${KEYWORDS})\s+)?(${REF})(?:\s+as\s+(${REF}))?(?:\s*<<.*?>>|\s*${LINK}|\s+\$\w+|\s+${COLOR})*\s*(?:\{\s*\}?|\[)?\s*$`,
  "i",
);
const BARE = /^[^"[(]/;

const unwrap = (ref: string) =>
  ref
    .replace(/^\(\)\s*/, "")
    .replace(/^"(.*)"$/, "$1")
    .replace(/^\[(.*)\]$/, "$1");

function declarationOf(line: string) {
  const m = DECLARATION.exec(line);
  if (!m) return null;
  const [, keyword, first = "", second] = m;
  // Without a keyword only `[x]` and `() x` declare something.
  if (!keyword && !/^(\[|\(\))/.test(first)) return null;
  // `"Label" as code` and `code as "Label"`: the unquoted one is the code.
  const code = second && (BARE.test(second) || !BARE.test(first)) ? second : first;
  const kind = keyword?.toLowerCase();
  return {
    code: unwrap(code),
    component: !kind || kind === "component" || kind === "interface",
    interface: kind === "interface" || first.startsWith("()"),
  };
}

/** The names a line may use for an element: `P.API` is written `API` inside package `P`. */
const namesOf = (name: string) => {
  const last = name.slice(name.lastIndexOf(".") + 1);
  return last === name ? [name] : [name, last];
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** PlantUML names an unnamed note `GMN<n>`; the SVG draws it like any other element. */
export const isNote = (name: string) => /(^|\.)GMN\d+$/.test(name);

function mentions(line: string, name: string): boolean {
  return namesOf(name).some((n) => new RegExp(`(?<!\\w)${escapeRegExp(n)}(?!\\w)`).test(line));
}

const split = (source: string) => source.split(/\r?\n/);

/**
 * The lines with their comments blanked out: nothing may be found or written inside one. Each line
 * keeps its length, so a position in it is the same in the source.
 */
function withoutComments(lines: string[]): string[] {
  let block = false;
  return lines.map((line) => {
    if (!block && line.trim().startsWith("'")) return " ".repeat(line.length);
    let out = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const pair = line.slice(i, i + 2);
      if (block) {
        if (pair === "'/") {
          block = false;
          out += "  ";
          i++;
        } else out += " ";
      } else if (!quoted && pair === "/'") {
        block = true;
        out += "  ";
        i++;
      } else {
        if (line[i] === '"') quoted = !quoted;
        out += line[i];
      }
    }
    return out;
  });
}

/**
 * The line of the rendered source that the SVG's number points at. PlantUML counts from the
 * `@start` line; some versions skip blank lines right after it. When a source does not open with
 * one (a comment first, or none at all) the server adds its own, so the count is from the top.
 */
function renderedLine({ name, sourceLine, rendered }: ElementRef): string | undefined {
  if (sourceLine === undefined) return undefined;
  const raw = split(rendered);
  const lines = withoutComments(raw);
  const start = lines.findIndex((l) => /^\s*@start\w+/i.test(l));
  let blank = 0;
  while (lines[start + 1 + blank]?.trim() === "") blank++;
  const wrapped = start > 0 && raw.slice(0, start).some((l) => l.trim() !== "");
  return (wrapped ? [sourceLine - 1] : [start + sourceLine, start + sourceLine + blank])
    .map((i) => lines[i])
    .find((l) => l !== undefined && mentions(l, name));
}

export function locateElement(source: string, ref: ElementRef): Located {
  if (isNote(ref.name)) return { kind: "unsupported" };
  const hint = renderedLine(ref);
  if (hint === undefined) return { kind: "missing" };
  const lines = withoutComments(split(source));
  const names = namesOf(ref.name);
  const reported = lines.indexOf(hint);
  // The reported line first: it wins when it declares the element itself.
  for (const [line, text] of [[reported, hint] as const, ...lines.entries()]) {
    if (line === -1) continue;
    const declared = declarationOf(text);
    if (!declared || !names.includes(declared.code)) continue;
    if (!declared.component) return { kind: "unsupported" };
    return {
      kind: "component",
      line,
      declared: true,
      interface: declared.interface,
      name: declared.code,
    };
  }
  const line = reported;
  if (line === -1) return { kind: "missing" };
  for (const name of names.toReversed()) {
    const isInterface = new RegExp(`\\(\\)\\s*"?${escapeRegExp(name)}(?!\\w)`).test(hint);
    if (isInterface || hint.includes(`[${name}]`)) {
      return { kind: "component", line, declared: false, interface: isInterface, name };
    }
  }
  return { kind: "unsupported" };
}

/** The color token of a declaration line, outside its quoted, bracketed and stereotype parts. */
function colorToken(line: string): { start: number; end: number } | null {
  const masked = line.replace(/"[^"]*"|\[\[.*?\]\]|\[[^\]]*\]|<<.*?>>/g, (m) =>
    "_".repeat(m.length),
  );
  const m = new RegExp(`\\s+(${COLOR})`).exec(masked);
  if (!m?.[1] || m[1].startsWith("##")) return null;
  return { start: m.index, end: m.index + m[0].length };
}

function parseToken(token: string) {
  const colors: ElementColors = {};
  const other: string[] = [];
  for (const part of token.trim().slice(1).split(";")) {
    const [key = "", value] = part.split(":");
    if (value !== undefined) {
      if (key === "back") colors.fill = value.replace("#", "");
      else if (key === "line") colors.line = value.replace("#", "");
      else if (key === "text") colors.text = value.replace("#", "");
      else other.push(part);
    } else if (key.includes(".")) other.push(part);
    else if (key) colors.fill = key;
  }
  return { colors, other };
}

export function readColors(source: string, at: Component): ElementColors {
  const line = withoutComments(split(source))[at.line];
  if (!at.declared || line === undefined) return {};
  const token = colorToken(line);
  return token ? parseToken(line.slice(token.start, token.end)).colors : {};
}

/** `code` is `line` with its comments blanked: the color goes before a trailing one. */
function withColors(line: string, code: string, { fill, line: border, text }: ElementColors) {
  const found = colorToken(code);
  const other = found ? parseToken(code.slice(found.start, found.end)).other : [];
  const parts = [fill, border && `line:${border}`, text && `text:${text}`, ...other].filter(
    Boolean,
  );
  const token = parts.length === 0 ? "" : ` #${parts.join(";")}`;
  if (found) return line.slice(0, found.start) + token + line.slice(found.end);
  const opener = /\s*(\{\s*\}?|\[)?\s*$/.exec(code) as RegExpExecArray;
  // `[name]` ends in a bracket that is not a body opener.
  const at = opener[1] === "[" || opener[1]?.startsWith("{") ? opener.index : code.trimEnd().length;
  return line.slice(0, at) + token + line.slice(at);
}

/** The source with the element's colors set to exactly `colors`; an empty object removes them. */
export function writeColors(source: string, at: Component, colors: ElementColors): string {
  const lines = split(source);
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const line = lines[at.line] ?? "";
  const empty = !colors.fill && !colors.line && !colors.text;
  if (!at.declared) {
    if (empty) return source;
    const indent = /^\s*/.exec(line)?.[0] ?? "";
    const declaration = at.interface ? `() "${at.name}"` : `[${at.name}]`;
    lines.splice(at.line + 1, 0, withColors(indent + declaration, indent + declaration, colors));
    return lines.join(eol);
  }
  const code = withoutComments(lines);
  const next = withColors(line, code[at.line] ?? "", colors);
  // A line that only named an element the source already had was there for the color.
  const redundant =
    empty &&
    /^\s*(\[[^\]]*\]|\(\)\s*("[^"]*"|\S+))\s*$/.test(next) &&
    code.slice(0, at.line).some((l) => mentions(l, at.name));
  if (redundant) lines.splice(at.line, 1);
  else lines[at.line] = next;
  return lines.join(eol);
}
