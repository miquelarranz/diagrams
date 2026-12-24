/**
 * Reads and writes the lines that style one thing in a Mermaid flowchart: `style ID …` for a node,
 * `classDef default …` for all nodes and `linkStyle N …` for the N-th edge. Only the clicked
 * thing's own lines are ever changed; anything else the source says stays as it is.
 */

export interface Paint {
  fill?: string;
  stroke?: string;
  color?: string;
  /** Corner radius in pixels. */
  corners?: number;
}

type Decl = [property: string, value: string];

interface Statement {
  /** Index of the line. */
  at: number;
  indent: string;
  keyword: "style" | "classDef" | "linkStyle";
  /** The node id, class names or edge numbers. */
  target: string;
  /** `interpolate x` of a linkStyle. */
  interpolate: string;
  decls: Decl[];
  end: string;
}

const STATEMENT =
  /^(\s*)(style|classDef|linkStyle)[ \t]+(default[ \t]*,[ \t]*\S+|\d+(?:[ \t]*,[ \t]*\d+)*|\S+)([ \t]+interpolate[ \t]+\S+)?(?:[ \t]+(.*?))?([ \t]*;)?[ \t]*$/;

/** Commas separate declarations, except escaped ones and those inside `rgb(…)`. */
const SEPARATOR = /(?<!\\),(?![^()]*\))/;

const declsOf = (text: string): Decl[] =>
  text.split(SEPARATOR).flatMap((part) => {
    const colon = part.indexOf(":");
    return colon < 0 ? [] : [[part.slice(0, colon).trim(), part.slice(colon + 1).trim()] as Decl];
  });

const eolOf = (source: string) => (source.includes("\r\n") ? "\r\n" : "\n");

/**
 * Which lines are statements: not comments, front matter, directives, or the inside of a label
 * that runs over several lines.
 */
function codeLines(lines: readonly string[]): boolean[] {
  const first = lines.findIndex((l) => l.trim() !== "");
  let front = false;
  let directive = false;
  let quoted = false;
  return lines.map((line, i) => {
    const text = line.trim();
    if (front) {
      front = text !== "---";
      return false;
    }
    if (i === first && text === "---") {
      front = true;
      return false;
    }
    if (directive || (!quoted && text.startsWith("%%{"))) {
      directive = !text.includes("}%%");
      return false;
    }
    if (!quoted && text.startsWith("%%")) return false;
    const inside = quoted;
    if ((line.split('"').length - 1) % 2 === 1) quoted = !quoted;
    return !inside;
  });
}

function statements(lines: readonly string[]): Statement[] {
  const code = codeLines(lines);
  return lines.flatMap((line, at) => {
    const m = code[at] ? STATEMENT.exec(line) : null;
    if (!m) return [];
    const [, indent = "", keyword, target = "", interpolate = "", decls = "", end = ""] = m;
    return [
      {
        at,
        indent,
        keyword: keyword as Statement["keyword"],
        target,
        interpolate,
        decls: declsOf(decls),
        end,
      },
    ];
  });
}

const textOf = (s: Statement) =>
  `${s.indent}${s.keyword} ${s.target}${s.interpolate}${
    s.decls.length > 0 ? ` ${s.decls.map(([k, v]) => `${k}:${v}`).join(",")}` : ""
  }${s.end}`;

const PROPERTIES = ["fill", "stroke", "color", "rx", "ry"];

const toDecls = ({ fill, stroke, color, corners }: Paint): Decl[] =>
  (
    [
      ["fill", fill],
      ["stroke", stroke],
      ["color", color],
      ["rx", corners === undefined ? undefined : `${corners}px`],
      ["ry", corners === undefined ? undefined : `${corners}px`],
    ] as const
  ).flatMap(([k, v]) => (v ? [[k, v] as Decl] : []));

function toPaint(decls: readonly Decl[]): Paint {
  const all = Object.fromEntries(decls);
  const corners = /^(\d+)(px)?$/.exec(all.rx ?? "")?.[1];
  return {
    ...(all.fill && { fill: all.fill }),
    ...(all.stroke && { stroke: all.stroke }),
    ...(all.color && { color: all.color }),
    ...(corners !== undefined && { corners: Number(corners) }),
  };
}

/** Where a new line goes: at the end, indented like the diagram's statements. */
function append(lines: string[], text: string) {
  const code = codeLines(lines);
  const indent =
    lines.map((l, i) => (code[i] ? /^([ \t]+)\S/.exec(l)?.[1] : undefined)).find(Boolean) ?? "  ";
  let end = lines.length;
  while (end > 0 && lines[end - 1]?.trim() === "") end--;
  lines.splice(end, 0, indent + text);
}

/** Puts `decls` into the statement: in place where it has the property, else after. */
function merge(into: Decl[], decls: readonly Decl[]): Decl[] {
  const next = new Map(into);
  for (const [k, v] of decls) next.set(k, v);
  return [...next];
}

/** Writes the lines that match exactly one `style` or `classDef`, which Mermaid adds up. */
function write(source: string, keyword: "style" | "classDef", target: string, paint: Paint) {
  const lines = source.split(/\r?\n/);
  const own = statements(lines).filter((s) => s.keyword === keyword && s.target === target);
  const wanted = toDecls(paint);
  const keys = new Set(wanted.map(([k]) => k));
  const now = new Map(own.flatMap((s) => s.decls));
  const changed = wanted.filter(([k, v]) => now.get(k) !== v);
  const last = own.at(-1);
  if (!last) {
    if (wanted.length === 0) return source;
    append(lines, `${keyword} ${target} ${wanted.map(([k, v]) => `${k}:${v}`).join(",")}`);
    return lines.join(eolOf(source));
  }
  /** A property is changed where it is set last, else added to the last line. */
  const home = (key: string) => own.findLast((s) => s.decls.some(([k]) => k === key)) ?? last;
  // From the bottom, so that removing a line leaves the others where they were.
  for (const s of own.toReversed()) {
    const kept = s.decls.filter(([k]) => !PROPERTIES.includes(k) || keys.has(k));
    const mine = changed.filter(([k]) => home(k) === s);
    const decls = merge(kept, mine);
    if (decls.length === 0) lines.splice(s.at, 1);
    else if (mine.length > 0 || kept.length !== s.decls.length)
      lines[s.at] = textOf({ ...s, decls });
  }
  return lines.join(eolOf(source));
}

const read = (source: string, keyword: "style" | "classDef", target: string) =>
  toPaint(
    statements(source.split(/\r?\n/))
      .filter((s) => s.keyword === keyword && s.target === target)
      .flatMap((s) => s.decls),
  );

export const readNodeStyle = (source: string, id: string) => read(source, "style", id);
export const writeNodeStyle = (source: string, id: string, paint: Paint) =>
  write(source, "style", id, paint);

export const readDefaultStyle = (source: string) => read(source, "classDef", "default");
export const writeDefaultStyle = (source: string, paint: Paint) =>
  write(source, "classDef", "default", paint);

const covers = (s: Statement, index: number) =>
  s.keyword === "linkStyle" && s.target.split(",").some((n) => n.trim() === String(index));

/** An edge takes the last `linkStyle` that names it, whole. */
export const readLinkStyle = (source: string, index: number): Paint =>
  toPaint(
    statements(source.split(/\r?\n/))
      .filter((s) => covers(s, index))
      .at(-1)?.decls ?? [],
  );

/** Sets the edge's line color; `{}` takes out what was set on the edge's own lines. */
export function writeLinkStyle(source: string, index: number, { stroke }: Paint): string {
  const lines = source.split(/\r?\n/);
  const naming = statements(lines).filter((s) => covers(s, index));
  const own = naming.filter((s) => s.target === String(index));
  const effective = naming.at(-1);
  if (!stroke) {
    const shared = naming.filter((s) => !own.includes(s)).at(-1)?.decls ?? [];
    // What only repeats a shared line was copied from it when the edge's line was written.
    const copied = ([k, v]: Decl) => shared.some(([key, value]) => key === k && value === v);
    for (const s of own.toReversed()) {
      if (shared.length > 0 && s.decls.every((d) => d[0] === "stroke" || copied(d))) {
        lines.splice(s.at, 1);
        continue;
      }
      const decls = s.decls.filter(([k]) => k !== "stroke");
      if (decls.length === 0 && !s.interpolate) lines.splice(s.at, 1);
      else lines[s.at] = textOf({ ...s, decls });
    }
    return lines.join(eolOf(source));
  }
  const decls = merge(effective?.decls ?? [], [["stroke", stroke]]);
  if (effective && effective === own.at(-1)) lines[effective.at] = textOf({ ...effective, decls });
  // A line shared with other edges is not this one's to change: a later line wins over it.
  else append(lines, `linkStyle ${index} ${decls.map(([k, v]) => `${k}:${v}`).join(",")}`);
  return lines.join(eolOf(source));
}

/** Whether two sources differ only in their style lines, so their edges are numbered alike. */
export function sameDrawing(a: string, b: string): boolean {
  const rest = (source: string) => {
    const lines = source.split(/\r?\n/);
    const styled = new Set(statements(lines).map((s) => s.at));
    return lines.filter((l, i) => !styled.has(i) && l.trim() !== "").join("\n");
  };
  return rest(a) === rest(b);
}
