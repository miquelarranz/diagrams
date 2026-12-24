import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiagramEditor, RENDER_DELAY_MS, SAVE_DELAY_MS } from "./diagram-editor";

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);
const draw = vi.hoisted(() => vi.fn());
vi.mock("./mermaid-renderer", () => ({ renderMermaid: draw }));

const FLOW = "flowchart LR\n  UI[Web app] --> API[API]\n  API --> DB[(Orders)]";
const node = (id: string, label: string, kind = "node") =>
  `<g class="${kind} default" id="mermaid-diagram-1-flowchart-${id}-0"><rect/><g class="label"><text><tspan>${label}</tspan></text></g></g>`;
const edge = (id: string, index: number, label: string) =>
  `<path class="flowchart-link" d="M0 0L1 1" data-edge="true" data-id="${id}" data-link-index="${index}" data-link-label="${label}"/>`;
const FLOW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g class="edgePaths">${edge("L_UI_API_0", 0, "Web app → API")}${edge("L_API_DB_0", 1, "API → Orders")}</g><g class="nodes">${node("UI", "Web app")}${node("API", "API")}${node("DB", "Orders", "rough-node")}</g></svg>`;

const SEQUENCE = "sequenceDiagram\n  actor U as User\n  participant A as API\n  U->>A: hi";
const SEQUENCE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g><rect class="actor actor-bottom" name="A"/><text class="actor actor-box">API</text></g><g><line class="actor-line" data-id="A" name="A"/><g data-et="participant" data-id="A"><rect class="actor actor-top" name="A"/><text class="actor actor-box">API</text></g></g><g class="actor-man actor-top" name="U" data-et="participant" data-id="U"><circle/><text class="actor actor-man">User</text></g><g class="actor-man actor-bottom" name="U"><circle data-testid="bottom-man"/><text class="actor actor-man">User</text></g></svg>`;

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
let saved: { source: string; style?: unknown }[] = [];
let text = FLOW;

beforeEach(() => {
  saved = [];
  text = FLOW;
  draw.mockReset();
  draw.mockImplementation(async (source: string) =>
    source.startsWith("sequenceDiagram") ? SEQUENCE_SVG : FLOW_SVG,
  );
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const diagram = {
        id: "d1",
        folderId: null,
        title: "Checkout flow",
        format: "mermaid",
        version: 1,
        themeId: null,
        createdAt: "",
        updatedAt: "",
        source: text,
      };
      if (url.endsWith("/themes")) return json([]);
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
const source = () => screen.getByLabelText("Mermaid source") as HTMLTextAreaElement;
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

async function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DiagramEditor id="d1" />
    </QueryClientProvider>,
  );
  await flush(RENDER_DELAY_MS);
  await flush();
}

describe("click to style a Mermaid flowchart", () => {
  it("opens a node's popover and writes one style line for it, which Reset removes", async () => {
    await mount();
    await open("API");
    expect(popover("API")).toHaveTextContent("Flowchart node");
    expect(screen.getByTestId("selection-frame")).toBeInTheDocument();

    await press("Fill #CCEFE9");
    expect(source().value).toBe(`${FLOW}\n  style API fill:#CCEFE9`);
    await press("Fill #DCE8FF");
    expect(source().value).toBe(`${FLOW}\n  style API fill:#DCE8FF`);
    expect(saved.at(-1)).toMatchObject({ source: source().value });
    expect(saved.at(-1)?.style).toBeUndefined();
    expect(popover("API")).toBeInTheDocument();

    await press("Reset");
    expect(source().value).toBe(FLOW);
  });

  it("styles a hand-drawn node, from the keyboard too", async () => {
    await mount();
    fireEvent.keyDown(element("Orders"), { key: "Enter" });
    await flush();
    await press("Fill #CCEFE9");
    expect(source().value).toBe(`${FLOW}\n  style DB fill:#CCEFE9`);
  });

  it("restyles every node with a classDef default line", async () => {
    await mount();
    await open("API");
    fireEvent.click(screen.getByRole("radio", { name: "All nodes" }));
    await flush();
    await press("Fill #FDE7C7");
    expect(source().value).toBe(`${FLOW}\n  classDef default fill:#FDE7C7`);
    expect(saved.at(-1)?.style).toBeUndefined();
    await press("Reset");
    expect(source().value).toBe(FLOW);
  });

  it("colors an edge through linkStyle", async () => {
    await mount();
    await open("API → Orders");
    expect(popover("API → Orders")).toHaveTextContent("Flowchart edge");
    fireEvent.change(screen.getByLabelText("Line color"), { target: { value: "#0f766e" } });
    await settle();
    expect(source().value).toBe(`${FLOW}\n  linkStyle 1 stroke:#0F766E`);
    await press("Reset");
    expect(source().value).toBe(FLOW);
  });

  it("does not number an edge from a drawing that is behind the source", async () => {
    await mount();
    await open("API → Orders");
    fireEvent.change(source(), { target: { value: `${FLOW}\n  DB --> UI` } });
    expect(screen.getByLabelText("Line color")).toBeDisabled();
    await settle();
    expect(screen.getByLabelText("Line color")).toBeEnabled();
  });
});

describe("click to style a Mermaid sequence diagram", () => {
  beforeEach(() => {
    text = SEQUENCE;
  });

  it("offers only all participants, written to the diagram's style", async () => {
    await mount();
    await open("API");
    expect(popover("API")).toHaveTextContent("Participant");
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["All participants"]);
    await press("Fill #CCEFE9");
    expect(source().value).toBe(SEQUENCE);
    expect(saved.at(-1)?.style).toEqual({ sequenceFill: "#CCEFE9" });
    await press("Reset");
    expect(saved.at(-1)?.style).toEqual({});
  });

  it("opens from the repeated participant under the lifeline too", async () => {
    await mount();
    fireEvent.click(screen.getByTestId("bottom-man"));
    await flush();
    expect(popover("User")).toBeInTheDocument();
  });
});
