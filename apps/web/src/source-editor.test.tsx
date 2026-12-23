import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import type { DiagramFormat } from "@diagrams/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceEditor } from "./source-editor";
import { TOUCH_QUERY } from "./use-mobile";

const stubTouch = (touch: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: touch && query === TOUCH_QUERY,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

function mount(
  value = "ab",
  { touch = true, readOnly = false, format = "plantuml" as DiagramFormat } = {},
) {
  stubTouch(touch);
  const onChange = vi.fn();
  const element = (next: DiagramFormat, text: string) => (
    <SourceEditor format={next} value={text} onChange={onChange} readOnly={readOnly} />
  );
  const { rerender } = render(element(format, value));
  const name = format === "mermaid" ? "Mermaid source" : "PlantUML source";
  const content = screen.getByRole("textbox", { name });
  const view = EditorView.findFromDOM(content) as EditorView;
  const show = (next: DiagramFormat, text: string) => rerender(element(next, text));
  return { content, view, onChange, show };
}
/** The text of every span the highlighter gave this colour. */
const coloured = (view: EditorView, kind: "dim" | "key" | "arrow") =>
  [...view.contentDOM.querySelectorAll(`.cm-code-${kind}`)].map((s) => s.textContent?.trim());
const focus = (view: EditorView) => act(() => view.focus());
const keys = () => screen.queryByRole("toolbar", { name: "Symbols" });
const key = (name: string) => screen.getByRole("button", { name });
/** A tap: the browser moves focus on mousedown unless it is prevented. */
const tap = (name: string) => {
  const button = key(name);
  if (fireEvent.mouseDown(button)) act(() => button.focus());
  fireEvent.click(button);
};

afterEach(() => vi.unstubAllGlobals());

describe("symbol keys", () => {
  it("shows only on touch screens while the editor has focus", () => {
    const { view } = mount();
    expect(keys()).not.toBeInTheDocument();
    focus(view);
    expect(keys()).toBeInTheDocument();
    act(() => view.contentDOM.blur());
    expect(keys()).not.toBeInTheDocument();
  });

  it("does not show with a mouse", () => {
    const { view } = mount("ab", { touch: false });
    focus(view);
    expect(keys()).not.toBeInTheDocument();
  });

  it("does not show in a read-only editor", () => {
    const { content } = mount("ab", { readOnly: true });
    fireEvent.focus(content);
    expect(keys()).not.toBeInTheDocument();
  });

  it.each([
    ["Insert -->", "a-->b", 4],
    ["Insert :", "a:b", 2],
    ['Insert "', 'a"b', 2],
    ["Insert #", "a#b", 2],
    ["Insert [ ]", "a[]b", 2],
  ])("%s inserts at the cursor and keeps focus", (name, text, cursor) => {
    const { view, content, onChange } = mount();
    focus(view);
    act(() => view.dispatch({ selection: { anchor: 1 } }));
    tap(name);
    expect(view.state.doc.toString()).toBe(text);
    expect(view.state.selection.main.head).toBe(cursor);
    expect(onChange).toHaveBeenLastCalledWith(text);
    expect(content).toHaveFocus();
  });

  it("replaces a selection, and wraps it in brackets", () => {
    const { view } = mount("Web app x");
    focus(view);
    act(() => view.dispatch({ selection: { anchor: 0, head: 7 } }));
    tap("Insert [ ]");
    expect(view.state.doc.toString()).toBe("[Web app] x");
    expect(view.state.selection.main).toMatchObject({ from: 1, to: 8 });
    tap("Insert #");
    expect(view.state.doc.toString()).toBe("[#] x");
  });

  it("stays while focus is on a key (keyboard users)", () => {
    const { view } = mount();
    focus(view);
    act(() => key("Insert #").focus());
    expect(keys()).toBeInTheDocument();
  });

  it("moves up above an on-screen keyboard that covers the editor", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    const { view } = mount();
    const root = view.dom.parentElement?.parentElement as HTMLElement;
    root.getBoundingClientRect = () => ({ bottom: 600, height: 400 }) as DOMRect;
    focus(view);
    await vi.waitFor(() => expect(root).toHaveStyle({ paddingBottom: "100px" }));
    viewport.height = 700;
    act(() => void viewport.dispatchEvent(new Event("resize")));
    await vi.waitFor(() => expect(root).toHaveStyle({ paddingBottom: "0px" }));
  });
});

describe("Mermaid symbol keys", () => {
  it("has its own set", () => {
    const { view } = mount("ab", { format: "mermaid" });
    focus(view);
    const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["[ ]", "-->", "{ }", "( )", "|", ":"].map((k) => `Insert ${k}`));
  });

  it.each([
    ["Insert [ ]", "a[]b", 2],
    ["Insert -->", "a-->b", 4],
    ["Insert { }", "a{}b", 2],
    ["Insert ( )", "a()b", 2],
    ["Insert |", "a|b", 2],
    ["Insert :", "a:b", 2],
  ])("%s inserts at the cursor", (name, text, cursor) => {
    const { view } = mount("ab", { format: "mermaid" });
    focus(view);
    act(() => view.dispatch({ selection: { anchor: 1 } }));
    tap(name);
    expect(view.state.doc.toString()).toBe(text);
    expect(view.state.selection.main.head).toBe(cursor);
  });

  it("follows the format", () => {
    const { view, show } = mount("ab", { format: "mermaid" });
    focus(view);
    show("plantuml", "ab");
    expect(screen.queryByRole("button", { name: "Insert { }" })).not.toBeInTheDocument();
    expect(key("Insert #")).toBeInTheDocument();
  });
});

describe("highlighting", () => {
  const PUML = "@startuml\nskinparam shadowing false\n[A] --> [B]\n' note\n@enduml";

  it("colours PlantUML directives, keywords and arrows", () => {
    const { view } = mount(PUML);
    expect(coloured(view, "dim")).toEqual(["@startuml", "' note", "@enduml"]);
    expect(coloured(view, "key")).toEqual(["skinparam shadowing false"]);
    expect(coloured(view, "arrow")).toEqual(["-->"]);
  });

  it("colours a Mermaid flowchart", () => {
    const source = [
      "%% the shop",
      "flowchart LR",
      "  subgraph back",
      "  UI[Web app] -->|checkout| API[API]",
      "  API -.-> WK[my-worker]",
      "  API ==> DB[(Orders)]",
      "  end",
      "  classDef hot fill:#f00",
    ].join("\n");
    const { view } = mount(source, { format: "mermaid" });
    expect(coloured(view, "dim")).toEqual(["%% the shop"]);
    expect(coloured(view, "key")).toEqual(["flowchart LR", "subgraph", "end", "classDef"]);
    expect(coloured(view, "arrow")).toEqual(["-->|checkout|", "-.->", "==>"]);
  });

  it.each([
    ["sequenceDiagram\n  A->>B: hi\n  B-->>A: ok\n  A-xB: no", ["->>", "-->>", "-x"]],
    ["classDiagram\n  A <|-- B\n  C *-- D\n  E o-- F\n  G ..> H", ["<|--", "*--", "o--", "..>"]],
    ["erDiagram\n  A ||--o{ B : has\n  C }|..|{ D : uses", ["||--o{", "}|..|{"]],
  ])("colours the arrows of %s", (source, arrows) => {
    const { view } = mount(source, { format: "mermaid" });
    expect(coloured(view, "arrow")).toEqual(arrows);
  });

  it("leaves words that only look like keywords or arrows", () => {
    const { view } = mount("flowchart TD\n  endpoint[Wait...] --- foo-xs[a - b]", {
      format: "mermaid",
    });
    expect(coloured(view, "key")).toEqual(["flowchart TD"]);
    expect(coloured(view, "arrow")).toEqual(["---"]);
  });

  it("switches with the format, without losing undo, wrapping or focus", () => {
    const { view, show, content } = mount("flowchart LR\n  A --> B", { format: "mermaid" });
    focus(view);
    show("plantuml", PUML);
    expect(coloured(view, "key")).toEqual(["skinparam shadowing false"]);
    expect(content).toHaveAttribute("aria-label", "PlantUML source");
    expect(content).toHaveClass("cm-lineWrapping");
    expect(content).toHaveFocus();
    act(() => void undo(view));
    expect(view.state.doc.toString()).toBe("flowchart LR\n  A --> B");
  });
});

describe("when the room for the editor changes", () => {
  it("scrolls the cursor back into view while focused", () => {
    let resized = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const { view } = mount("ab", { touch: false });
    const scroll = vi.spyOn(EditorView, "scrollIntoView");
    act(() => resized());
    expect(scroll).not.toHaveBeenCalled();
    focus(view);
    act(() => resized());
    expect(scroll).toHaveBeenCalledWith(0);
    scroll.mockRestore();
  });
});

describe("typing on touch screens", () => {
  it("is never auto-capitalised, auto-corrected or spellchecked", () => {
    const { content } = mount();
    expect(content).toHaveAttribute("autocapitalize", "off");
    expect(content).toHaveAttribute("autocorrect", "off");
    expect(content).toHaveAttribute("autocomplete", "off");
    expect(content).toHaveAttribute("spellcheck", "false");
  });

  // iOS zooms the page when a field with text under 16 px takes focus.
  it("uses 16 px text on touch screens", () => {
    const { view } = mount();
    expect(view.dom.parentElement?.parentElement).toHaveClass("pointer-coarse:text-base");
  });
});
