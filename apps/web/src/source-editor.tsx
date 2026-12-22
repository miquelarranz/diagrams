import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  lineNumbers,
  MatchDecorator,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { type Ref, useEffect, useImperativeHandle, useRef } from "react";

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
  ".cm-puml-dim": { color: "var(--code-dim)" },
  ".cm-puml-key": { color: "var(--code-key)" },
  ".cm-puml-arrow": { color: "var(--code-arrow)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--accent-soft)",
  },
});

/** Light-weight PlantUML colouring: directives dim, keywords teal, arrows indigo. */
const highlighter = new MatchDecorator({
  regexp:
    /^@(?:startuml|enduml).*$|^(?:skinparam|!theme|left to right direction|top to bottom direction).*$|<?[-.]+(?:\[[^\]]*\])?[-.]*>+|'.*$/gm,
  decoration: (m) => {
    const t = m[0];
    const cls =
      t.startsWith("@") || t.startsWith("'")
        ? "cm-puml-dim"
        : /^[<.-]/.test(t)
          ? "cm-puml-arrow"
          : "cm-puml-key";
    return Decoration.mark({ class: cls });
  },
});
const highlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = highlighter.createDeco(view);
    }
    update(u: ViewUpdate) {
      this.decorations = highlighter.updateDeco(u, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);

/** What a caller can ask of the editor. */
export type SourceEditorHandle = { focus: () => void };

/**
 * CodeMirror 6 over a string. `value` is applied when it differs from the document
 * (restore, reload); typing reports through `onChange`.
 */
export function SourceEditor({
  value,
  onChange,
  readOnly = false,
  ref,
}: {
  ref?: Ref<SourceEditorHandle>;
  value: string;
  onChange: (value: string) => void;
  /** Fixed for the life of the editor (mount with a key to change it). */
  readOnly?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useImperativeHandle(ref, () => ({ focus: () => view.current?.focus() }), []);

  useEffect(() => {
    const v = new EditorView({
      parent: host.current as HTMLDivElement,
      state: EditorState.create({
        doc: value,
        extensions: [
          theme,
          lineNumbers(),
          highlight,
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
          EditorView.contentAttributes.of({ "aria-label": "PlantUML source" }),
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
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div ref={host} className="h-full overflow-auto pt-3 font-mono text-[13px]" />;
}
