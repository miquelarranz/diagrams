import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isNote } from "./element-source";
import { sanitizeSvg } from "./sanitize-svg";

/** A component-like element of the rendered diagram, as the SVG describes it. */
export interface DiagramElement {
  name: string;
  /** The text drawn on it. */
  label: string;
  sourceLine: number | undefined;
}

export interface Frame {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** PlantUML versions differ in the attribute that names an element. */
const nameOf = (g: Element) =>
  g.getAttribute("data-qualified-name") ??
  g.getAttribute("data-entity") ??
  g.getAttribute("data-participant") ??
  "";

const GROUPS = "g.entity, g.cluster, g.participant";

/** Notes are drawn as entities too, but have nothing to style here. */
const styleable = (g: Element) => g.matches("g.entity") && !isNote(nameOf(g));

function read(g: Element): DiagramElement {
  const line = g.getAttribute("data-source-line");
  const name = nameOf(g);
  const texts = [...g.querySelectorAll("text")].map((t) => t.textContent?.trim() ?? "");
  return {
    name,
    label: texts.find((t) => t && !/^[«<]/.test(t)) ?? name,
    sourceLine: line === null ? undefined : Number(line),
  };
}

const find = (host: Element, name: string) =>
  [...host.querySelectorAll("g.entity")].find((g) => nameOf(g) === name);

interface Props {
  svg: string;
  /** The drawing styles itself with a style sheet (Mermaid). */
  keepStyle?: boolean;
  /** Scale down to the card's width. */
  fit: boolean;
  /** The name of the selected element. */
  selected: string | null;
  onSelect: (element: DiagramElement | null) => void;
  /** A click on something that cannot be styled here. */
  onUnsupported: () => void;
  /** Drawn over the selected element's frame. */
  children?: (frame: Frame) => ReactNode;
}

/** The rendered SVG inline in the page, so that its components can be clicked. */
export function InlineDiagram({
  svg,
  keepStyle = false,
  fit,
  selected,
  onSelect,
  onUnsupported,
  children,
}: Props) {
  const wrapper = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);

  useLayoutEffect(() => {
    const el = host.current as HTMLDivElement;
    el.replaceChildren(sanitizeSvg(svg, { keepStyle }));
    const root = el.querySelector("svg");
    if (root) {
      root.setAttribute("preserveAspectRatio", "xMidYMid meet");
      root.style.display = "block";
    }
    for (const g of [...el.querySelectorAll("g.entity")].filter(styleable)) {
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", `Style ${read(g).label}`);
      g.classList.add("cursor-pointer");
    }
  }, [svg, keepStyle]);

  useLayoutEffect(() => {
    const root = host.current?.querySelector("svg");
    if (!root) return;
    root.style.maxWidth = fit ? "100%" : "none";
    root.style.height = fit ? "auto" : (root.getAttribute("height") ?? "auto");
  }, [svg, fit]);

  useLayoutEffect(() => {
    const measure = () => {
      const g = selected === null ? undefined : find(host.current as Element, selected);
      if (!g) return setFrame(null);
      const box = g.getBoundingClientRect();
      const outer = wrapper.current as HTMLElement;
      const origin = outer.getBoundingClientRect();
      // The frame is drawn inside the wrapper, which may be zoomed: undo its scale.
      const scale = outer.offsetWidth ? origin.width / outer.offsetWidth : 1;
      setFrame({
        top: (box.top - origin.top) / scale,
        left: (box.left - origin.left) / scale,
        width: box.width / scale,
        height: box.height / scale,
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper.current as Element);
    return () => observer.disconnect();
  }, [svg, fit, selected]);

  // A new render can move the selected element's line, or remove it.
  const select = useRef(onSelect);
  select.current = onSelect;
  const current = useRef(selected);
  current.current = selected;
  useEffect(() => {
    if (current.current === null) return;
    const g = find(host.current as Element, current.current);
    select.current(g ? read(g) : null);
  }, [svg]);

  const pick = (target: Element) => {
    const el = host.current as Element;
    const group = target.closest(GROUPS);
    if (group && styleable(group)) return onSelect(read(group));
    onSelect(null);
    // Some diagram types (activity) name nothing: there a click on a shape is all we know.
    const unnamed =
      !el.querySelector(GROUPS) && target.matches("rect, ellipse, polygon, path, text");
    if (group || unnamed) onUnsupported();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only delegates their events
    <div
      ref={wrapper}
      className={`relative ${fit ? "max-w-full" : "max-w-none"}`}
      onClick={(e) => host.current?.contains(e.target as Node) && pick(e.target as Element)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        if (!(e.target as Element).matches("g.entity[role=button]")) return;
        e.preventDefault();
        pick(e.target as Element);
      }}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: a group of buttons, not form fields */}
      <div
        ref={host}
        role="group"
        aria-label="Rendered diagram"
        className="overflow-hidden rounded-row bg-paper [contain:paint]"
      />
      {frame && children?.(frame)}
    </div>
  );
}
