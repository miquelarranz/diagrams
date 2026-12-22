import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** How the content is moved and magnified, on top of the size that fits it in the frame. */
export type View = { zoom: number; x: number; y: number };
export const FITTED: View = { zoom: 1, x: 0, y: 0 };

/** Where the fingers are: their midpoint (from the frame's centre) and the distance between them. */
type Grip = { x: number; y: number; spread: number };

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 8;
/** A finger may wobble this far and still be a tap. */
const TAP_SLOP = 8;
/** Room left around a fitted diagram. */
const MARGIN = 12;

/**
 * The view after the fingers moved from `from` to `to`: what was under them stays under them.
 * `base` is the fitting scale; a diagram fitted very small may be magnified further.
 */
export function moveView(view: View, from: Grip, to: Grip, base: number): View {
  const factor = from.spread > 0 && to.spread > 0 ? to.spread / from.spread : 1;
  const max = Math.max(MAX_ZOOM, 3 / base);
  const zoom = Math.min(max, Math.max(MIN_ZOOM, view.zoom * factor));
  const k = zoom / view.zoom;
  return { zoom, x: to.x - (from.x - view.x) * k, y: to.y - (from.y - view.y) * k };
}

type Point = { x: number; y: number };

function grip(points: Point[], frame: Element): Grip {
  const box = frame.getBoundingClientRect();
  const [a = { x: 0, y: 0 }, b = a] = points;
  return {
    x: (a.x + b.x) / 2 - box.left - box.width / 2,
    y: (a.y + b.y) / 2 - box.top - box.height / 2,
    spread: Math.hypot(b.x - a.x, b.y - a.y),
  };
}

/** A frame whose content is fitted into it, and can be dragged and pinch-zoomed. */
export function PanZoom({
  fitRequest,
  onGesture,
  children,
}: {
  /** Change it to go back to the fitted view. */
  fitRequest: number;
  /** A drag or pinch started. */
  onGesture?: () => void;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [base, setBase] = useState(1);
  const [view, setView] = useState(FITTED);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<Point>({ x: 0, y: 0 });
  /** Whether the current touch is a gesture rather than a tap. */
  const moved = useRef(false);

  useEffect(() => setView(FITTED), [fitRequest]);

  useLayoutEffect(() => {
    const outer = frame.current as HTMLDivElement;
    const inner = content.current as HTMLDivElement;
    // Layout sizes: the transform does not change them.
    const measure = () => {
      const { offsetWidth: w, offsetHeight: h } = inner;
      const width = outer.clientWidth - 2 * MARGIN;
      const height = outer.clientHeight - 2 * MARGIN;
      if (w > 0 && h > 0 && width > 0 && height > 0) setBase(Math.min(1, width / w, height / h));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  // Events from portals (the element popover) bubble here through React: they are not ours.
  const inside = (e: { currentTarget: Element; target: EventTarget }) =>
    e.currentTarget.contains(e.target as Node);

  const onPointerDown = (e: PointerEvent) => {
    if (!inside(e) || e.button !== 0) return;
    const at = { x: e.clientX, y: e.clientY };
    if (pointers.current.size === 0) {
      moved.current = false;
      start.current = at;
    }
    pointers.current.set(e.pointerId, at);
  };

  const onPointerMove = (e: PointerEvent) => {
    const map = pointers.current;
    const before = map.get(e.pointerId);
    if (!before) return;
    const at = { x: e.clientX, y: e.clientY };
    if (!moved.current) {
      const far = Math.hypot(at.x - start.current.x, at.y - start.current.y) > TAP_SLOP;
      if (!far && map.size < 2) return;
      moved.current = true;
      // Only now: capturing earlier would take the tap away from the element under the finger.
      for (const id of map.keys()) frame.current?.setPointerCapture(id);
      onGesture?.();
    }
    const outer = frame.current as HTMLDivElement;
    const from = grip([...map.values()], outer);
    map.set(e.pointerId, at);
    const to = grip([...map.values()], outer);
    setView((v) => moveView(v, from, to, base));
  };

  const release = (e: PointerEvent) => pointers.current.delete(e.pointerId);

  return (
    <div
      ref={frame}
      className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden"
      style={{
        backgroundImage: "radial-gradient(var(--line) 1px, transparent 1px)",
        backgroundSize: "18px 18px",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={(e) => !moved.current && release(e)}
      onClickCapture={(e) => {
        if (!moved.current || !inside(e)) return;
        moved.current = false;
        e.stopPropagation();
      }}
    >
      <div
        ref={content}
        data-testid="pan-zoom-content"
        className="w-max shrink-0"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${base * view.zoom})` }}
      >
        {children}
      </div>
    </div>
  );
}
