/**
 * Mermaid lays a diagram out in one synchronous pass that no timeout can interrupt, so what would
 * freeze the page is refused before drawing. The limits keep the slowest accepted diagram to a few
 * seconds on a desktop: graph layouts cost about 5 ms a relation and grow faster than linearly,
 * sequence and time-based diagrams about 1 ms a line.
 */
type Limit = {
  /** Statements: lines, and what `;` separates. */
  statements: number;
  /** Relations, however they are laid out over lines. */
  links: number;
};

const GRAPH: Limit = { statements: 300, links: 300 };
const LINEAR: Limit = { statements: 1500, links: 1500 };
/** Many lines are cheap here: members, attributes, styles. */
const DETAILED: Limit = { statements: 600, links: 300 };

/** By Mermaid's name for the type; any other type gets `GRAPH`. */
const LIMITS: Record<string, Limit> = {
  classDiagram: DETAILED,
  er: DETAILED,
  stateDiagram: DETAILED,
  "flowchart-v2": { statements: 600, links: 500 },
  sequence: LINEAR,
  gantt: LINEAR,
  timeline: LINEAR,
  journey: LINEAR,
  gitGraph: LINEAR,
};

/** A packet field is a few characters of source however many bits it covers. */
const MAX_PACKET_BITS = 50_000;

const LINK = /-{2,}>{0,2}|->>?|-\.|\.{2}|={2,}>?/g;

function packetBits(source: string): number {
  let end = 0;
  let added = 0;
  for (const [, plus, last] of source.matchAll(/(?:\+\s*(\d+)|(\d+))\s*:/g)) {
    if (plus) added += Number(plus);
    else end = Math.max(end, Number(last));
  }
  return end + added;
}

/** Throws when drawing the source would take too long. */
export function assertDrawable(type: string | undefined, source: string): void {
  const limit = LIMITS[type ?? ""] ?? GRAPH;
  // `&` puts several flowchart nodes in one statement.
  const separator = type?.startsWith("flowchart") ? /[\n\r;&]/ : /[\n\r;]/;
  const statements = source.split(separator).filter((s) => !/^\s*(%%.*)?$/.test(s)).length;
  const links = source.match(LINK)?.length ?? 0;
  if (statements > limit.statements) {
    throw new Error(`Diagram too large to draw: more than ${limit.statements} lines`);
  }
  if (links > limit.links) {
    throw new Error(`Diagram too large to draw: more than ${limit.links} relations`);
  }
  if (type === "packet" && packetBits(source) > MAX_PACKET_BITS) {
    throw new Error(`Diagram too large to draw: more than ${MAX_PACKET_BITS} bits`);
  }
}
