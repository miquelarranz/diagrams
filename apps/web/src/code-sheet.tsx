import type { DiagramFormat } from "@diagrams/shared";
import { type ReactNode, useRef } from "react";
import { flushSync } from "react-dom";
import { SourceEditor, type SourceEditorHandle } from "./source-editor";
import { LANGUAGES } from "./source-languages";
import { BottomSheet, Icon, IconButton } from "./ui";
import { useVisualViewport } from "./use-visual-viewport";

/** Handle, label row and one line of source. */
const PEEK_HEIGHT = 128;
/**
 * The least that half may be while typing: handle (22), label row (36), one line of source with its
 * padding (34), symbol keys (44), borders, and room to scroll the cursor into. A phone held sideways has less than twice that left
 * above its keyboard.
 */
const HALF_MIN_HEIGHT = 150;
export const PEEK = 0;
export const HALF = 1;
export const FULL = 2;

/** The first line that says something: `@startuml` alone does not. */
const firstLine = (source: string) =>
  source.split("\n").find((line) => line.trim() && !line.startsWith("@start")) ?? "";

const lineCount = (source: string, format: DiagramFormat) => {
  const n = source.trimEnd().split("\n").length;
  return `${LANGUAGES[format].label}, ${n} line${n === 1 ? "" : "s"}`;
};

/** The phone's source editor: a sheet over the diagram, which stays usable. */
export function CodeSheet({
  format,
  source,
  onChange,
  snap,
  onSnapChange,
  onHeightChange,
  saveState,
  notices,
}: {
  format: DiagramFormat;
  source: string;
  onChange: (source: string) => void;
  snap: number;
  onSnapChange: (snap: number) => void;
  onHeightChange: (covered: number) => void;
  saveState: ReactNode;
  /** Shown here when the sheet covers the page's own. */
  notices: ReactNode;
}) {
  const editor = useRef<SourceEditorHandle>(null);
  const peek = snap === PEEK;
  const viewport = useVisualViewport(true);
  const half = viewport && viewport.height / 2 < HALF_MIN_HEIGHT ? HALF_MIN_HEIGHT : 0.5;
  const edit = () => {
    // Shown and focused within the tap, or iOS will not open the keyboard.
    flushSync(() => onSnapChange(HALF));
    editor.current?.focus();
  };
  const collapse = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    onSnapChange(PEEK);
  };
  return (
    <BottomSheet
      open
      modal={false}
      title="Source"
      // Peek, half and full.
      snapPoints={[PEEK_HEIGHT, half, 1]}
      snap={snap}
      onSnapChange={onSnapChange}
      onHeightChange={onHeightChange}
      // Escape outside the editor: never gone, only down.
      onOpenChange={() => onSnapChange(PEEK)}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 pl-4 pr-3">
        <span className="text-[11.5px] font-semibold uppercase tracking-wider text-muted">
          Source
        </span>
        {peek ? (
          <>
            <span className="text-xs text-muted">{lineCount(source, format)}</span>
            <button
              type="button"
              className="relative ml-auto flex h-8 items-center gap-1.5 rounded-pill bg-accent-soft px-3 text-[13px] font-semibold text-accent-fg after:absolute after:-inset-y-1.5 after:inset-x-0"
              onClick={edit}
            >
              <Icon name="expand" />
              Edit
            </button>
          </>
        ) : (
          <>
            {saveState}
            <IconButton label="Collapse source" className="ml-auto h-9 w-11" onClick={collapse}>
              <Icon name="chevd" size={14} />
            </IconButton>
          </>
        )}
      </div>
      {peek && (
        <p className="shrink-0 overflow-hidden whitespace-pre px-4 font-mono text-[13px] leading-[22px] text-muted">
          {firstLine(source)}
        </p>
      )}
      {snap === FULL && <div className="shrink-0 px-3">{notices}</div>}
      {/* Always mounted: Edit focuses it at once, and its undo history survives collapsing. */}
      <div hidden={peek} className="min-h-0 flex-1 border-t border-line">
        <SourceEditor ref={editor} format={format} value={source} onChange={onChange} />
      </div>
    </BottomSheet>
  );
}
