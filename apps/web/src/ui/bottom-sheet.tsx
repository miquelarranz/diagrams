import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useReturnFocus } from "./dialog";
import { Icon } from "./icon";
import { IconButton } from "./primitives";

/** A height: up to 1 it is a fraction of the visible viewport, above 1 it is pixels. */
export type SnapPoint = number;

export type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible name; not drawn, the content brings its own header. */
  title: string;
  /** The heights the sheet settles on, e.g. `[96, 0.5, 1]` for peek, half and full. */
  snapPoints: SnapPoint[];
  /** Index into `snapPoints` the sheet opens at. */
  defaultSnap?: number;
  /** Index into `snapPoints`, when the caller controls it. */
  snap?: number;
  onSnapChange?: (snap: number) => void;
  /**
   * How far up from the bottom of the window the settled sheet reaches, in pixels (the on-screen
   * keyboard under it included), so the page can keep its content above it.
   */
  onHeightChange?: (covered: number) => void;
  /**
   * Modal dims and blocks the page and closes on Escape, scrim tap and swipe down. Non-modal
   * leaves the page usable and only closes on Escape outside a text field (or by the caller).
   */
  modal?: boolean;
  /** The sheet has gone and handed focus back: safe to move focus elsewhere. */
  onClosed?: () => void;
  children: ReactNode;
};

/** The usual height of a sheet: most of the screen. */
export const SHEET_HEIGHT: SnapPoint = 0.68;
/** For a list in a modal sheet: the usual height, or the whole screen. */
export const SHEET_SNAP_POINTS: SnapPoint[] = [SHEET_HEIGHT, 1];

/** Dragging this far below the lowest snap point (at most) closes a modal sheet. */
const CLOSE_DISTANCE = 80;

/** The part of the window that is not covered, e.g. by the on-screen keyboard. */
function useVisualViewport() {
  const read = () => {
    const height = window.visualViewport?.height ?? window.innerHeight;
    const offsetTop = window.visualViewport?.offsetTop ?? 0;
    return { height, bottom: Math.max(0, window.innerHeight - height - offsetTop) };
  };
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    const target: EventTarget = window.visualViewport ?? window;
    const update = () => setViewport(read());
    update();
    target.addEventListener("resize", update);
    target.addEventListener("scroll", update);
    return () => {
      target.removeEventListener("resize", update);
      target.removeEventListener("scroll", update);
    };
  }, []);
  return viewport;
}

const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest("input, textarea, [contenteditable]:not([contenteditable=false])") !== null;

/** A sheet that slides up from the bottom, with a drag handle and snap heights. */
export function BottomSheet({ open, onOpenChange, modal = true, ...rest }: BottomSheetProps) {
  const returnFocus = useReturnFocus();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      <DialogPrimitive.Portal>
        {modal ? (
          <DialogPrimitive.Overlay data-sheet-scrim className="fixed inset-0 z-50 bg-scrim" />
        ) : null}
        <Sheet
          {...rest}
          modal={modal}
          onClose={() => onOpenChange(false)}
          returnFocus={returnFocus}
        />
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Mounted only while open, so the snap point starts over on every opening. */
function Sheet({
  title,
  snapPoints,
  defaultSnap = 0,
  snap,
  onSnapChange,
  onHeightChange,
  modal,
  onClose,
  onClosed,
  returnFocus,
  children,
}: Omit<BottomSheetProps, "open" | "onOpenChange" | "modal"> & {
  modal: boolean;
  onClose: () => void;
  returnFocus: ReturnType<typeof useReturnFocus>;
}) {
  const viewport = useVisualViewport();
  const [ownSnap, setOwnSnap] = useState(defaultSnap);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const drag = useRef<{ y: number; height: number } | null>(null);
  const content = useRef<HTMLDivElement | null>(null);

  const heights = snapPoints.map((point) =>
    Math.min(point <= 1 ? point * viewport.height : point, viewport.height),
  );
  const current = snap ?? ownSnap;
  const height = heights[current] ?? heights[0] ?? 0;
  // Snap indexes from the lowest height to the highest.
  const order = heights.map((_, i) => i).sort((a, b) => (heights[a] ?? 0) - (heights[b] ?? 0));
  const rank = order.indexOf(current);

  const moveTo = (index: number | undefined) => {
    if (index === undefined || index === current) return;
    setOwnSnap(index);
    onSnapChange?.(index);
  };

  // The keyboard shrinks the sheet: keep the field being typed in on screen. Scroll right away
  // (there may be no transition) and again when the sheet has reached its new height.
  const revealFocused = useCallback(() => {
    const focused = document.activeElement;
    if (isTextField(focused) && content.current?.contains(focused)) {
      focused?.scrollIntoView({ block: "nearest" });
    }
  }, []);
  useEffect(revealFocused, [viewport.height]);

  useEffect(() => {
    onHeightChange?.(height + viewport.bottom);
  }, [height, viewport.bottom]);

  const draggedTo = (y: number) => {
    const start = drag.current;
    if (!start) return null;
    return Math.max(0, Math.min(viewport.height, start.height + start.y - y));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, height };
  };

  const onPointerMove = (event: PointerEvent) => {
    const next = draggedTo(event.clientY);
    if (next !== null) setDragHeight(next);
  };

  const endDrag = () => {
    drag.current = null;
    setDragHeight(null);
  };

  const onPointerUp = (event: PointerEvent) => {
    const released = draggedTo(event.clientY);
    endDrag();
    if (released === null) return;
    const lowest = heights[order[0] ?? 0] ?? 0;
    if (modal && released < lowest - Math.min(CLOSE_DISTANCE, lowest / 3)) {
      onClose();
      return;
    }
    const distance = (i: number) => Math.abs((heights[i] ?? 0) - released);
    moveTo(order.reduce((best, i) => (distance(i) < distance(best) ? i : best), current));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const target = {
      ArrowUp: Math.min(rank + 1, order.length - 1),
      ArrowDown: Math.max(rank - 1, 0),
      Home: 0,
      End: order.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    moveTo(order[target]);
  };

  return (
    <DialogPrimitive.Content
      ref={content}
      aria-describedby={undefined}
      className={`fixed inset-x-0 z-50 flex animate-sheet-up motion-reduce:animate-none flex-col overflow-hidden rounded-t-[20px] border-t border-line bg-card shadow-[0_-10px_30px_rgba(20,25,40,0.14)] ${
        dragHeight === null ? "transition-[height] duration-200 motion-reduce:transition-none" : ""
      }`}
      style={{ bottom: viewport.bottom, height: dragHeight ?? height }}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "height")
          revealFocused();
      }}
      onOpenAutoFocus={(event) => {
        returnFocus.remember();
        // A non-modal sheet must not steal focus from the page (or pop the keyboard).
        if (!modal) event.preventDefault();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        // Non-modal: if focus has already moved on to the page, leave it there. A text field that
        // took it keeps it either way: this runs a tick after closing, and blurring a name field
        // that has just appeared would cancel it.
        const focused = document.activeElement;
        const free = !focused || focused === document.body;
        if (free || (modal && !isTextField(focused))) returnFocus.restore();
        onClosed?.();
      }}
      onInteractOutside={modal ? undefined : (event) => event.preventDefault()}
      onEscapeKeyDown={(event) => {
        // In a non-modal sheet, Escape in an editor belongs to the editor.
        if (!modal && isTextField(event.target)) event.preventDefault();
      }}
    >
      <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Resize sheet"
        aria-orientation="vertical"
        aria-valuemin={1}
        aria-valuemax={order.length}
        aria-valuenow={rank + 1}
        aria-valuetext={`Height ${rank + 1} of ${order.length}`}
        className="flex h-[22px] shrink-0 cursor-ns-resize touch-none items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <span aria-hidden="true" className="h-1 w-10 rounded-pill bg-[var(--line-number)]" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {children}
      </div>
    </DialogPrimitive.Content>
  );
}

/** The title row of a sheet, with its close button. */
export function SheetHeader({
  title,
  subtitle,
  onClose,
  closeLabel = "Close",
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  closeLabel?: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line pb-2 pl-4 pr-2">
      <div className="min-w-0">
        {/* The sheet's own `title` already names it for screen readers. */}
        <div aria-hidden="true" className="text-base font-semibold text-ink">
          {title}
        </div>
        {subtitle && <div className="text-[12.5px] text-muted">{subtitle}</div>}
      </div>
      <IconButton label={closeLabel} className="ml-auto size-11 shrink-0" onClick={onClose}>
        <Icon name="x" size={14} />
      </IconButton>
    </div>
  );
}
