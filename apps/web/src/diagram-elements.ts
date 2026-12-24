/**
 * What can be clicked in a rendered diagram: PlantUML's components, a Mermaid flowchart's nodes and
 * edges, and a Mermaid sequence diagram's participants.
 */
import { isNote } from "./element-source";

export interface DiagramElement {
  kind: "component" | "node" | "edge" | "participant";
  /** The component's name, the node's or participant's id, or the edge's drawn id. */
  name: string;
  /** The text drawn on it. */
  label: string;
  /** PlantUML: the SVG's `data-source-line`. */
  sourceLine?: number;
  /** An edge's place in the source, as `linkStyle` counts. */
  linkIndex?: number;
  /** A participant's second drawing, under the lifeline. */
  bottom?: boolean;
}

/** Tells apart what is selected, across redraws. */
export const keyOf = (e: DiagramElement) => `${e.kind}:${e.bottom ? "bottom:" : ""}${e.name}`;

/** PlantUML versions differ in the attribute that names an element. */
const plantName = (g: Element) =>
  g.getAttribute("data-qualified-name") ??
  g.getAttribute("data-entity") ??
  g.getAttribute("data-participant") ??
  "";

/** PlantUML's groups, styleable or not. */
export const GROUPS = "g.entity, g.cluster, g.participant";

const NODE = 'g.node[id*="-flowchart-"], g.rough-node[id*="-flowchart-"]';
const EDGE = "[data-link-index]";
/** The top drawing is marked; `prepareElements` marks the box under the lifeline. */
const PARTICIPANT = 'g[data-et="participant"], g.actor-man, g[data-actor-box]';

/** Every element that can be clicked, one for each drawing of it. */
export const ELEMENTS = `g.entity, ${NODE}, ${EDGE}, ${PARTICIPANT}`;

const nodeId = (g: Element) => /^.*?-flowchart-(.+)-\d+$/.exec(g.id)?.[1];

const textsOf = (g: Element) =>
  [...g.querySelectorAll("text")].map((text) => {
    // Mermaid puts each row of a label in a span of its own.
    const rows = [...text.querySelectorAll(":scope > tspan")].map((t) => t.textContent?.trim());
    return (rows.length > 0 ? rows.join(" ") : (text.textContent ?? "")).trim();
  });

/** The element a clickable group, path or label draws; null when there is nothing to style. */
export function readElement(el: Element): DiagramElement | null {
  if (el.matches("g.entity")) {
    // Notes are drawn as entities too, but have nothing to style here.
    if (isNote(plantName(el))) return null;
    const line = el.getAttribute("data-source-line");
    const name = plantName(el);
    return {
      kind: "component",
      name,
      label: textsOf(el).find((t) => t && !/^[«<]/.test(t)) ?? name,
      ...(line !== null && { sourceLine: Number(line) }),
    };
  }
  if (el.matches(NODE)) {
    const name = nodeId(el);
    if (name === undefined) return null;
    return { kind: "node", name, label: textsOf(el).join(" ").trim() || name };
  }
  if (el.matches(EDGE)) {
    const name = el.getAttribute("data-id") ?? "";
    return {
      kind: "edge",
      name,
      label: el.getAttribute("data-link-label") ?? name,
      linkIndex: Number(el.getAttribute("data-link-index")),
    };
  }
  if (el.matches(PARTICIPANT)) {
    const rect = el.querySelector(":scope > rect.actor");
    const name =
      el.getAttribute("data-id") ?? el.getAttribute("name") ?? rect?.getAttribute("name") ?? "";
    if (!name) return null;
    const bottom = el.matches(".actor-bottom") || !!rect?.matches(".actor-bottom");
    return {
      kind: "participant",
      name,
      label: textsOf(el).join(" ").trim() || name,
      ...(bottom && { bottom }),
    };
  }
  return null;
}

/** The drawing of an element, by its key: of an edge, its line before its label. */
export function findElement(host: Element, key: string): Element | undefined {
  const drawn = [...host.querySelectorAll(ELEMENTS)].filter((el) => {
    const element = readElement(el);
    return element !== null && keyOf(element) === key;
  });
  return drawn.find((el) => el.matches("path")) ?? drawn[0];
}

const HIT_WIDTH = "16";

/**
 * Makes the elements buttons. An edge is too thin to hit, so it gets a wide, unseen twin; the
 * line itself is the button for the keyboard.
 */
export function prepareElements(host: Element): void {
  for (const rect of host.querySelectorAll("rect.actor.actor-bottom")) {
    rect.parentElement?.setAttribute("data-actor-box", "");
  }
  for (const el of [...host.querySelectorAll(ELEMENTS)]) {
    const element = readElement(el);
    if (!element) continue;
    el.classList.add("cursor-pointer");
    // One button for each element: not the second drawings, and not an edge's label.
    if (element.bottom || (element.kind === "edge" && !el.matches("path"))) continue;
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", `Style ${element.label}`);
    if (element.kind !== "edge") continue;
    const hit = el.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
    for (const name of ["d", "data-id", "data-link-index", "data-link-label"]) {
      const value = el.getAttribute(name);
      if (value !== null) hit.setAttribute(name, value);
    }
    hit.setAttribute("data-hit", "true");
    hit.setAttribute("class", "cursor-pointer");
    hit.setAttribute(
      "style",
      `fill: none; stroke: transparent; stroke-width: ${HIT_WIDTH}px; pointer-events: stroke`,
    );
    el.after(hit);
  }
}
