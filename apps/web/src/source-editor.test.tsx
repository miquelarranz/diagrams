import { EditorView } from "@codemirror/view";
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

function mount(value = "ab", { touch = true, readOnly = false } = {}) {
  stubTouch(touch);
  const onChange = vi.fn();
  render(<SourceEditor value={value} onChange={onChange} readOnly={readOnly} />);
  const content = screen.getByRole("textbox", { name: "PlantUML source" });
  const view = EditorView.findFromDOM(content) as EditorView;
  return { content, view, onChange };
}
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
