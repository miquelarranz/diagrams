import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import type { DiagramFormat } from "@diagrams/shared";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { LANGUAGES } from "./source-languages";
import { useIsTouch } from "./use-mobile";

/** Colours come from the CSS variables, so the editor follows the `.dark` class. */
const theme = EditorView.theme({
  "&": { backgroundColor: "var(--card)", color: "var(--ink)", height: "100%" },
  ".cm-content": { caretColor: "var(--ink)" },
  ".cm-cursor": { borderLeftColor: "var(--ink)" },
  ".cm-gutters": {
    backgroundColor: "var(--card)",
    color: "var(--line-number)",
    border: "none",
  },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "22px" },
  ".cm-code-dim": { color: "var(--code-dim)" },
  ".cm-code-key": { color: "var(--code-key)" },
  ".cm-code-arrow": { color: "var(--code-arrow)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--accent-soft)",
  },
});

/** A pair goes around the selection; anything else replaces it. */
function insert(view: EditorView, open: string, close: string) {
  const { from, to } = view.state.selection.main;
  const inner = close ? view.state.sliceDoc(from, to) : "";
  const start = from + open.length;
  view.dispatch({
    changes: { from, to, insert: open + inner + close },
    selection: { anchor: start, head: start + inner.length },
    scrollIntoView: true,
    userEvent: "input.type",
  });
  view.focus();
}

/** Height of the symbol row (`h-11`). */
const KEYS_HEIGHT = 44;

/**
 * How much of the bottom of `element` is under the on-screen keyboard. iOS does not resize the page
 * for it, so only the visual viewport knows. Zero inside the code sheet, which sits above it.
 */
function useCovered(element: { current: HTMLElement | null }, enabled: boolean) {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    const target = element.current;
    if (!enabled || !viewport || !target) return;
    let frame = 0;
    // A frame later, once whatever else follows the keyboard (the code sheet) has moved.
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { bottom, height } = target.getBoundingClientRect();
        const hidden = bottom - viewport.offsetTop - viewport.height;
        setCovered(Math.max(0, Math.min(hidden, height - KEYS_HEIGHT)));
      });
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(target);
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    document.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      document.removeEventListener("scroll", measure, true);
      setCovered(0);
    };
  }, [enabled]);
  return covered;
}

/** Everything that depends on the format, to swap it in a live editor. */
const languageOf = (format: DiagramFormat) => [
  LANGUAGES[format].highlight,
  EditorView.contentAttributes.of({ "aria-label": `${LANGUAGES[format].label} source` }),
];

/** What a caller can ask of the editor. */
export type SourceEditorHandle = { focus: () => void };

/**
 * CodeMirror 6 over a string. `value` is applied when it differs from the document
 * (restore, reload); typing reports through `onChange`. On touch screens a focused editor has a
 * row of symbol keys under it, above the on-screen keyboard. Highlighting and keys are the
 * `format`'s.
 */
export function SourceEditor({
  format,
  value,
  onChange,
  readOnly = false,
  ref,
}: {
  ref?: Ref<SourceEditorHandle>;
  format: DiagramFormat;
  value: string;
  onChange: (value: string) => void;
  /** Fixed for the life of the editor (mount with a key to change it). */
  readOnly?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const language = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useImperativeHandle(ref, () => ({ focus: () => view.current?.focus() }), []);
  const touch = useIsTouch();
  const [focused, setFocused] = useState(false);
  const keys = touch && focused && !readOnly;
  const root = useRef<HTMLDivElement>(null);
  const covered = useCovered(root, keys);

  // Focus anywhere inside, so that reaching a key with a keyboard does not remove it.
  useEffect(() => {
    const element = root.current as HTMLDivElement;
    const enter = () => setFocused(true);
    const leave = (event: FocusEvent) => {
      if (!element.contains(event.relatedTarget as Node | null)) setFocused(false);
    };
    element.addEventListener("focusin", enter);
    element.addEventListener("focusout", leave);
    return () => {
      element.removeEventListener("focusin", enter);
      element.removeEventListener("focusout", leave);
    };
  }, []);

  useEffect(() => {
    const v = new EditorView({
      parent: host.current as HTMLDivElement,
      state: EditorState.create({
        doc: value,
        extensions: [
          theme,
          lineNumbers(),
          language.current.of(languageOf(format)),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
          EditorView.contentAttributes.of({
            // Source is code: a phone keyboard must leave it as typed.
            autocapitalize: "off",
            autocomplete: "off",
            autocorrect: "off",
            spellcheck: "false",
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: language.current.reconfigure(languageOf(format)) });
  }, [format]);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  // The keys, the keyboard or the code sheet changed the room there is: keep the cursor in it.
  useEffect(() => {
    const resize = new ResizeObserver(() => {
      const v = view.current;
      if (v?.hasFocus)
        v.dispatch({ effects: EditorView.scrollIntoView(v.state.selection.main.head) });
    });
    resize.observe(host.current as HTMLDivElement);
    return () => resize.disconnect();
  }, []);

  return (
    // 16 px on touch screens: iOS zooms the whole page when a smaller field takes focus.
    <div
      ref={root}
      className="flex h-full min-h-0 flex-col font-mono text-[13px] pointer-coarse:text-base"
      style={{ paddingBottom: covered }}
    >
      <div ref={host} className="min-h-0 flex-1 overflow-auto pt-3" />
      {keys && (
        <div
          role="toolbar"
          aria-label="Symbols"
          className="flex h-11 shrink-0 items-center gap-2 border-t border-line bg-canvas px-3"
        >
          {LANGUAGES[format].symbols.map(({ label, open, close }) => (
            <button
              key={label}
              type="button"
              aria-label={`Insert ${label}`}
              // The whole row height is the tap target; the key drawn in it is smaller.
              className="group flex h-full flex-1 items-center text-[13px] text-ink-2"
              // Keeps focus in the editor, so the keyboard stays open and the cursor stays put.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => view.current && insert(view.current, open, close)}
            >
              <span className="h-8 w-full rounded-[8px] border border-line bg-card leading-[30px] group-active:bg-hover">
                {label}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
