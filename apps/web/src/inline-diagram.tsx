import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type DiagramElement,
  ELEMENTS,
  findElement,
  GROUPS,
  prepareElements,
  readElement,
} from "./diagram-elements";
import { sanitizeSvg } from "./sanitize-svg";

export interface Frame {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface Props {
  svg: string;
  /** The drawing styles itself with a style sheet (Mermaid). */
  keepStyle?: boolean;
  /** Scale down to the card's width. */
  fit: boolean;
  /** The key of the selected element (`keyOf`). */
  selected: string | null;
  onSelect: (element: DiagramElement | null) => void;
  /** A click on something that cannot be styled here. */
  onUnsupported: () => void;
  /** Drawn over the selected element's frame. */
  children?: (frame: Frame) => ReactNode;
}

/** The rendered SVG inline in the page, so that its elements can be clicked. */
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
    prepareElements(el);
  }, [svg, keepStyle]);

  useLayoutEffect(() => {
    const root = host.current?.querySelector("svg");
    if (!root) return;
    root.style.maxWidth = fit ? "100%" : "none";
    root.style.height = fit ? "auto" : (root.getAttribute("height") ?? "auto");
  }, [svg, fit]);

  useLayoutEffect(() => {
    const measure = () => {
      const g = selected === null ? undefined : findElement(host.current as Element, selected);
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
    const g = findElement(host.current as Element, current.current);
    select.current(g ? readElement(g) : null);
  }, [svg]);

  const pick = (target: Element) => {
    const el = host.current as Element;
    const holder = target.closest(ELEMENTS);
    const element = holder && el.contains(holder) ? readElement(holder) : null;
    if (element) return onSelect(element);
    onSelect(null);
    // Some diagram types (activity) name nothing: there a click on a shape is all we know.
    const group = target.closest(GROUPS);
    const unnamed =
      !el.querySelector(`${GROUPS}, ${ELEMENTS}`) &&
      target.matches("rect, ellipse, polygon, path, text");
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
        if (!(e.target as Element).matches("[role=button]")) return;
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
