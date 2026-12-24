import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiagramEditor, RENDER_DELAY_MS, SAVE_DELAY_MS } from "./diagram-editor";
import { emit } from "./live";
import { MOBILE_QUERY, SHORT_TOUCH_QUERY } from "./use-mobile";

const drawMermaid = vi.hoisted(() => vi.fn());
vi.mock("./mermaid-renderer", () => ({ renderMermaid: drawMermaid }));
vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);

const SOURCE = "@startuml\n[Web app] --> [API] : checkout\n@enduml\n";
const diagram = (version: number, source = SOURCE) => ({
  id: "d1",
  folderId: null,
  title: "Orders overview",
  format: "plantuml",
  version,
  themeId: null,
  createdAt: "",
  updatedAt: "",
  source,
});
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

let revisions: { version: number; createdAt: string }[] = [];
let renderFails = false;
let conflict = false;
const fetchMock = vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method ?? "GET";
  if (url.endsWith("/themes")) return json(200, []);
  if (url.endsWith("/diagrams") && method === "GET") return json(200, []);
  if (url.endsWith("/restore")) {
    return conflict ? json(409, { error: "conflict" }) : json(200, diagram(3, "[Old] --> [API]"));
  }
  if (url.includes("/revisions")) return json(200, revisions);
  if (url.endsWith("/render")) {
    return renderFails
      ? json(422, { error: "render_error", message: "Syntax error on line 2" })
      : Promise.resolve(new Response('<svg width="100" height="50"><text>ok</text></svg>'));
  }
  if (method !== "GET") {
    return conflict
      ? json(409, { error: "conflict" })
      : json(200, diagram(2, JSON.parse(init?.body as string).source));
  }
  return json(200, diagram(1));
});

/** `portrait` is a phone held upright, `landscape` one held sideways (844 x 390). */
const media = { portrait: true, landscape: false };
const listeners = new Set<() => void>();
const stubMedia = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return (
        (query === MOBILE_QUERY && media.portrait) ||
        (query === SHORT_TOUCH_QUERY && media.landscape)
      );
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
const rotate = (landscape: boolean) =>
  act(() => {
    media.portrait = !landscape;
    media.landscape = landscape;
    for (const fn of listeners) fn();
  });

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const sheet = () => screen.getByRole("dialog", { name: "Source" });
const editor = () => screen.getByRole("textbox", { name: "PlantUML source", hidden: true });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DiagramEditor id="d1" />
    </QueryClientProvider>,
  );
  await flush();
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  revisions = [];
  renderFails = false;
  conflict = false;
  media.portrait = true;
  media.landscape = false;
  listeners.clear();
  fetchMock.mockClear();
  stubMedia();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("mobile editor", () => {
  it("names the format of a Mermaid diagram on the code sheet", async () => {
    const mermaid = { ...diagram(1, "flowchart LR\n  A --> B"), format: "mermaid" };
    fetchMock.mockImplementationOnce(() => json(200, mermaid));
    await mount();
    expect(within(sheet()).getByText("Mermaid, 2 lines")).toBeInTheDocument();
    press("Edit");
    expect(screen.getByRole("textbox", { name: "Mermaid source" })).toHaveFocus();
  });

  it("shows the diagram with the code sheet peeking at the first line", async () => {
    await mount();
    expect(screen.getByRole("group", { name: "Rendered diagram" })).toHaveTextContent("ok");
    const inside = within(sheet());
    expect(inside.getByText("[Web app] --> [API] : checkout")).toBeInTheDocument();
    expect(inside.getByText("PlantUML, 3 lines")).toBeInTheDocument();
    expect(inside.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(inside.queryByRole("textbox", { name: "PlantUML source" })).not.toBeInTheDocument();
    expect(screen.queryByText("Preview")).not.toBeInTheDocument();
  });

  it("opens to half and focuses the editor on Edit, and keeps the text when collapsed", async () => {
    await mount();
    press("Edit");
    expect(editor()).toHaveFocus();
    expect(within(sheet()).getByRole("slider")).toHaveAttribute("aria-valuenow", "2");
    fireEvent.change(editor(), { target: { value: "[A] --> [B]" } });
    press("Collapse source");
    expect(editor()).not.toHaveFocus();
    expect(within(sheet()).getByRole("slider")).toHaveAttribute("aria-valuenow", "1");
    expect(within(sheet()).getByText("PlantUML, 1 line")).toBeInTheDocument();
    press("Edit");
    expect(editor()).toHaveValue("[A] --> [B]");
  });

  it("renders and autosaves what is typed", async () => {
    await mount();
    press("Edit");
    fetchMock.mockClear();
    fireEvent.change(editor(), { target: { value: "[A] --> [B]" } });
    await flush(RENDER_DELAY_MS);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/render$/), expect.anything());
    await flush(SAVE_DELAY_MS);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/diagrams\/d1$/),
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("shows a render error over the last good diagram", async () => {
    await mount();
    press("Edit");
    renderFails = true;
    fireEvent.change(editor(), { target: { value: "[A" } });
    await flush(RENDER_DELAY_MS);
    expect(screen.getByRole("alert")).toHaveTextContent("Syntax error on line 2");
    expect(screen.getByRole("group", { name: "Rendered diagram" })).toHaveTextContent("ok");
  });

  it("shows the conflict notice, inside the sheet when it covers the page", async () => {
    await mount();
    press("Edit");
    conflict = true;
    fireEvent.change(editor(), { target: { value: "[A] --> [B]" } });
    await flush(SAVE_DELAY_MS);
    expect(screen.getByRole("alert")).toHaveTextContent("changed elsewhere");
    expect(sheet()).not.toContainElement(screen.getByRole("alert"));
    fireEvent.keyDown(within(sheet()).getByRole("slider"), { key: "End" });
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("changed elsewhere");
    expect(screen.getAllByRole("button", { name: "Keep mine" })).toHaveLength(1);
  });

  it("shows the deleted notice", async () => {
    await mount();
    act(() => emit({ type: "diagram", action: "deleted", id: "d1" }));
    expect(screen.getByRole("alert")).toHaveTextContent("deleted outside the app");
  });

  it("floats theme, Customize, History and Fit over the diagram", async () => {
    await mount();
    const tools = within(screen.getByRole("toolbar", { name: "Diagram tools" }));
    for (const name of ["Theme", "Customize", "History", "Fit"]) {
      expect(tools.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  describe("Customize sheet", () => {
    const customize = () => screen.getByRole("dialog", { name: "Customize" });
    const open = async () => {
      await mount();
      press("Customize");
      await flush();
    };
    const pick = (value: string) =>
      fireEvent.change(within(customize()).getByRole("textbox", { name: "Accent" }), {
        target: { value },
      });

    it("opens in place of the code sheet, with the diagram still shown", async () => {
      await open();
      expect(screen.queryByRole("dialog", { name: "Source" })).not.toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Rendered diagram" })).toHaveTextContent("ok");
      // Never the whole screen, so the diagram stays above it.
      const slider = within(customize()).getByRole("slider", { name: "Resize sheet" });
      fireEvent.keyDown(slider, { key: "End" });
      expect(parseFloat(customize().style.height)).toBeLessThan(window.innerHeight * 0.75);
      expect(within(customize()).getByText("No theme, this diagram only")).toBeInTheDocument();
    });

    it("renders each change while the sheet stays open", async () => {
      await open();
      fetchMock.mockClear();
      pick("#112233");
      await flush(RENDER_DELAY_MS);
      const [, init] = fetchMock.mock.calls.find(([url]) => url.endsWith("/render")) ?? [];
      expect(JSON.parse(init?.body as string).style).toEqual({ accent: "#112233" });
      expect(customize()).toBeInTheDocument();
    });

    it("counts changes, and resets one or all of them", async () => {
      await open();
      const inside = () => within(customize());
      expect(inside().getByText("No changes")).toBeInTheDocument();
      pick("#112233");
      expect(inside().getByText("1 change")).toBeInTheDocument();
      expect(inside().getByRole("button", { name: "Save as theme…" })).toBeEnabled();
      press("Reset Accent");
      expect(inside().getByText("No changes")).toBeInTheDocument();
      pick("#112233");
      press("Reset all");
      expect(inside().getByText("No changes")).toBeInTheDocument();
      expect(inside().getByRole("textbox", { name: "Accent" })).toHaveValue("");
    });

    it.each([
      ["a wide phone", false],
      ["a narrow phone", true],
    ])("opens beside the diagram on %s held sideways, with touch rows", async (_, narrow) => {
      media.portrait = narrow;
      media.landscape = true;
      await open();
      expect(screen.queryByRole("dialog", { name: "Customize" })).not.toBeInTheDocument();
      const row = screen.getByRole("textbox", { name: "Accent" }).closest("[data-setting-row]");
      expect(row?.closest("[data-touch]")).not.toBeNull();
      expect(screen.getByRole("toolbar", { name: "Diagram tools" })).toBeInTheDocument();
    });

    it("keeps the panel open when the phone is rotated", async () => {
      await open();
      rotate(true);
      expect(screen.getByRole("textbox", { name: "Accent" })).toBeInTheDocument();
      rotate(false);
      expect(customize()).toBeInTheDocument();
    });

    it("gives way to the History sheet, over the code sheet again", async () => {
      await open();
      fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
      fireEvent.click(screen.getByRole("menuitem", { name: "History" }));
      await flush();
      expect(screen.getByRole("dialog", { name: "History" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Customize" })).not.toBeInTheDocument();
      press("Close");
      expect(sheet()).toBeInTheDocument();
    });

    it("closes back to the code sheet", async () => {
      await open();
      press("Close Customize");
      expect(screen.queryByRole("dialog", { name: "Customize" })).not.toBeInTheDocument();
      expect(sheet()).toBeInTheDocument();
    });
  });

  it("offers the SVG and PNG downloads in the header menu", async () => {
    await mount();
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "Download SVG" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Download PNG" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Copy image" })).not.toBeInTheDocument();
  });

  it("offers Copy image for a Mermaid diagram, and says when there is nothing to export", async () => {
    drawMermaid.mockRejectedValueOnce(new Error("Parse error on line 1"));
    const plantuml = fetchMock.getMockImplementation() as typeof fetchMock;
    fetchMock.mockImplementation((url, init) =>
      url.endsWith("/diagrams/d1")
        ? json(200, { ...diagram(1, "flowchart"), format: "mermaid" })
        : plantuml(url, init),
    );
    await mount();
    await flush();
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "Copy image" })).toHaveAttribute("data-disabled");
    expect(screen.getByText("Nothing to export")).toBeInTheDocument();
    fetchMock.mockImplementation(plantuml);
  });

  it("keeps the open sheet and the text when the phone is rotated", async () => {
    await mount();
    press("Edit");
    fireEvent.change(editor(), { target: { value: "[A] --> [B]" } });
    rotate(true);
    expect(within(sheet()).getByRole("slider")).toHaveAttribute("aria-valuenow", "2");
    expect(editor()).toHaveValue("[A] --> [B]");
    rotate(false);
    expect(editor()).toHaveValue("[A] --> [B]");
  });

  // 190 px is what a phone held sideways has left above its keyboard: half of it would put the
  // editor's symbol keys under the keyboard.
  it.each([
    [190, "150px"],
    [500, "250px"],
    [130, "130px"],
  ])("gives the open sheet room for typing in %i px", async (height, expected) => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    await mount();
    press("Edit");
    act(() => {
      viewport.height = height;
      viewport.dispatchEvent(new Event("resize"));
    });
    expect(sheet()).toHaveStyle({ height: expected });
  });

  it("keeps the desktop layout on a wide screen", async () => {
    media.portrait = false;
    await mount();
    press("Customize");
    expect(screen.getByRole("button", { name: "Close Customize" })).toBeInTheDocument();
    expect(screen.getByText("Source")).toBeInTheDocument();
    expect(screen.getByText("Preview")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  });
});

describe("history sheet", () => {
  const history = () => screen.getByRole("dialog", { name: "History" });
  const gone = () =>
    expect(screen.queryByRole("dialog", { name: "History" })).not.toBeInTheDocument();
  const open = async () => {
    revisions = [
      { version: 1, createdAt: "2026-01-02T10:00:00Z" },
      { version: 0, createdAt: "2026-01-01T10:00:00Z" },
    ];
    await mount();
    press("History");
    await flush();
  };

  it("lists the versions in a sheet over the diagram, keeping the code sheet", async () => {
    await open();
    const inside = within(history());
    expect(inside.getByText("v1")).toBeInTheDocument();
    expect(inside.getByText("Current")).toBeInTheDocument();
    expect(inside.getByRole("button", { name: "Restore version 0" })).toBeInTheDocument();
    expect(screen.getByText("[Web app] --> [API] : checkout")).toBeInTheDocument();
  });

  it("restores in one tap and stays open", async () => {
    await open();
    press("Restore version 0");
    await flush();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/revisions\/0\/restore$/),
      expect.objectContaining({ method: "POST" }),
    );
    expect(history()).toBeInTheDocument();
    press("Close");
    expect(editor()).toHaveValue("[Old] --> [API]");
  });

  it("shows a restore conflict inside the sheet, with its choices", async () => {
    await open();
    conflict = true;
    press("Restore version 0");
    await flush();
    const alert = within(history()).getByRole("alert");
    expect(alert).toHaveTextContent("changed elsewhere");
    expect(within(alert).getByRole("button", { name: "Keep mine" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Keep mine", hidden: true })).toHaveLength(1);
  });

  it("closes on Escape", async () => {
    await open();
    fireEvent.keyDown(history(), { key: "Escape" });
    gone();
    expect(sheet()).toBeInTheDocument();
  });

  it("closes on swipe down", async () => {
    await open();
    const handle = within(history()).getByRole("slider");
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientY: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 700 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 700 });
    gone();
  });

  it("is a card, not a sheet, on a wide screen", async () => {
    media.portrait = false;
    await mount();
    press("History");
    await flush();
    expect(screen.getByText("No earlier versions yet.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
