import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiagramEditor, RENDER_DELAY_MS, SAVE_DELAY_MS } from "./diagram-editor";

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);

const SOURCE = "@startuml\n[Web app] --> [API]\ndatabase Orders\n@enduml";
const entity = (name: string, line?: number) =>
  `<g class="entity" data-qualified-name="${name}"${line === undefined ? "" : ` data-source-line="${line}"`}><rect/><text>${name}</text></g>`;
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect data-testid="background"/>${entity("Web app", 1)}${entity("API", 1)}${entity("Orders", 2)}${entity("Ghost")}<g class="entity" data-qualified-name="GMN8" data-source-line="1"><path/><text>hello</text></g></svg>`;

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
let saved: { source: string; style?: unknown }[] = [];

beforeEach(() => {
  saved = [];
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const diagram = {
        id: "d1",
        folderId: null,
        title: "Orders overview",
        format: "plantuml",
        version: 1,
        themeId: null,
        createdAt: "",
        updatedAt: "",
        source: SOURCE,
      };
      if (url.endsWith("/themes")) return json([]);
      if (url.endsWith("/render")) return Promise.resolve(new Response(SVG));
      if (init?.method === "PUT") {
        const body = JSON.parse(init.body as string);
        saved.push(body);
        return json({ ...diagram, ...body, version: 1 + saved.length });
      }
      return json(diagram);
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const settle = () => flush(RENDER_DELAY_MS + SAVE_DELAY_MS);
const source = () => screen.getByLabelText("PlantUML source") as HTMLTextAreaElement;
const element = (name: string) => screen.getByRole("button", { name: `Style ${name}` });
const popover = (name: string) => screen.queryByRole("dialog", { name: `Style ${name}` });
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const open = async (name: string) => {
  fireEvent.click(element(name));
  await flush();
};
const allComponents = async () => {
  fireEvent.click(screen.getByRole("radio", { name: "All components" }));
  await flush();
};

async function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DiagramEditor id="d1" />
    </QueryClientProvider>,
  );
  await flush();
  await flush();
}

describe("click to style", () => {
  it("opens a component's popover and closes it on a click on the background", async () => {
    await mount();
    await open("API");
    expect(popover("API")).toHaveTextContent("Component");
    expect(screen.getByTestId("selection-frame")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("background"));
    await flush();
    expect(popover("API")).not.toBeInTheDocument();
  });

  it("opens from the keyboard", async () => {
    await mount();
    fireEvent.keyDown(element("API"), { key: "Enter" });
    await flush();
    expect(popover("API")).toBeInTheDocument();
  });

  it("writes this element's color on its own source line, and Reset takes it out", async () => {
    await mount();
    await open("API");
    await press("Fill #DCE8FF");
    expect(source().value).toBe(
      "@startuml\n[Web app] --> [API]\n[API] #DCE8FF\ndatabase Orders\n@enduml",
    );
    expect(saved.at(-1)).toMatchObject({ source: source().value });
    expect(saved.at(-1)?.style).toBeUndefined();
    expect(popover("API")).toBeInTheDocument();

    await press("Reset");
    expect(source().value).toBe(SOURCE);
  });

  it("changes all components through the diagram's style, shown in Customize", async () => {
    await mount();
    await open("API");
    await allComponents();
    await press("Fill #CCEFE9");
    expect(source().value).toBe(SOURCE);
    expect(saved.at(-1)?.style).toEqual({ componentFill: "#CCEFE9" });
    expect(screen.getByRole("button", { name: /Customize/ })).toHaveTextContent("1");
  });

  it("says to edit the source when the line cannot be found, and changes nothing", async () => {
    await mount();
    await open("Ghost");
    expect(popover("Ghost")).toHaveTextContent("Edit this one in the source");
    expect(screen.queryByRole("button", { name: /^Fill / })).not.toBeInTheDocument();
    expect(source().value).toBe(SOURCE);
  });

  it("opens the Customize panel for an unsupported element", async () => {
    await mount();
    await open("Orders");
    expect(popover("Orders")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close Customize" })).toBeInTheDocument();
  });

  it("treats a note as unsupported: not a button, and a click opens Customize", async () => {
    await mount();
    expect(screen.queryByRole("button", { name: "Style hello" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("hello"));
    await flush();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close Customize" })).toBeInTheDocument();
  });

  it("keeps text typed since the last render when the popover writes", async () => {
    await mount();
    await open("API");
    fireEvent.change(source(), { target: { value: `' typed\n${SOURCE}` } });
    // Before the preview has caught up.
    fireEvent.click(screen.getByRole("button", { name: "Fill #DCE8FF" }));
    await settle();
    expect(source().value).toBe(
      "' typed\n@startuml\n[Web app] --> [API]\n[API] #DCE8FF\ndatabase Orders\n@enduml",
    );
  });
});
