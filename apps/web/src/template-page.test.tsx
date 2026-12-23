import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { NewTemplate, TemplatePage } from "./template-page";
import { UnsavedContext } from "./unsaved";
import { MOBILE_QUERY } from "./use-mobile";

const drawMermaid = vi.fn((..._: unknown[]) =>
  Promise.resolve('<svg xmlns="http://www.w3.org/2000/svg"/>'),
);
vi.mock("./mermaid-renderer", () => ({
  renderMermaid: (...args: unknown[]) => drawMermaid(...args),
}));

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);

const tpl = (id: string, name: string, builtin = false) => ({
  id,
  name,
  builtin,
  format: "plantuml",
  isDefault: false,
  title: `${name} title`,
  source: `@startuml\n' ${name}\n@enduml\n`,
  createdAt: "",
  updatedAt: "",
});
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

let templates: ReturnType<typeof tpl>[];
let calls: { method: string; url: string; body?: Record<string, unknown> }[];
let conflictOnPatch = false;

beforeEach(() => {
  templates = [tpl("component", "Component", true), tpl("t1", "Mine")];
  calls = [];
  dirtyCalls = [];
  conflictOnPatch = false;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ method, url, body });
      if (url === "/api/templates" && method === "GET") return json(200, templates);
      if (url === "/api/templates" && method === "POST") {
        const t = { ...tpl(`n${templates.length}`, body.name), ...body };
        templates.push(t);
        return json(201, t);
      }
      if (url === "/api/templates/t1" && method === "PATCH") {
        if (conflictOnPatch) return json(409, { error: "duplicate_template_name" });
        return json(200, { ...templates[1], ...body });
      }
      if (url === "/api/templates/t1" && method === "DELETE") return json(204, null);
      if (url === "/api/diagrams" && method === "POST") return json(201, { id: "d9" });
      if (url === "/api/themes") return json(200, []);
      if (url === "/api/render") return json(200, "<svg/>");
      return json(404, {});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

let dirtyCalls: boolean[] = [];

function mount(node: React.ReactNode, path: string) {
  const { hook } = memoryLocation({ path, record: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Router hook={hook}>
        <UnsavedContext.Provider value={(d) => dirtyCalls.push(d)}>{node}</UnsavedContext.Provider>
      </Router>
    </QueryClientProvider>,
  );
}
const editSource = (v: string) =>
  fireEvent.change(screen.getByLabelText("PlantUML source"), { target: { value: v } });
const writes = () => calls.filter((c) => c.method !== "GET" && c.url !== "/api/render");

describe("TemplatePage", () => {
  it("edits a Mermaid template as Mermaid", async () => {
    templates[1] = { ...tpl("t1", "Mine"), format: "mermaid" };
    mount(<TemplatePage id="t1" />, "/templates/t1");
    expect(await screen.findByLabelText("Mermaid source")).toBeInTheDocument();
  });

  it("saves nothing until Save, then saves name, title and source", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    const name = await screen.findByLabelText("Name");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Title of new diagrams"));
    await userEvent.type(screen.getByLabelText("Title of new diagrams"), "Fresh");
    editSource("@startuml\nA -> B\n@enduml\n");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(name).toHaveValue("Mine");
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
    expect(writes()).toHaveLength(1);
    expect(writes()[0]?.body).toEqual({
      name: "Mine",
      title: "Fresh",
      source: "@startuml\nA -> B\n@enduml\n",
    });
  });

  it("reports unsaved edits to the shell, and clears them after Save", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByLabelText("Name");
    expect(dirtyCalls.at(-1)).toBe(false);
    editSource("changed");
    expect(dirtyCalls.at(-1)).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(dirtyCalls.at(-1)).toBe(false));
  });

  it("shows a name conflict on the Name field", async () => {
    conflictOnPatch = true;
    mount(<TemplatePage id="t1" />, "/templates/t1");
    const name = await screen.findByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Taken");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("A template with this name already exists")).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("rejects a name another template has without calling the API", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    const name = await screen.findByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, " component ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("A template with this name already exists")).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("creates a diagram from the template without saving it", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByLabelText("Name");
    editSource("@startuml\nX\n@enduml\n");
    await userEvent.click(screen.getByRole("button", { name: "New diagram from this" }));
    await userEvent.click(await screen.findByRole("button", { name: "Create diagram" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: "POST",
      url: "/api/diagrams",
      body: { title: "Mine title", source: "@startuml\nX\n@enduml\n", format: "plantuml" },
    });
  });

  it("shows built-ins read-only and duplicates with a numbered copy name", async () => {
    templates.push(tpl("c", "Component copy"));
    mount(<TemplatePage id="component" />, "/templates/component");
    expect(await screen.findByLabelText("Name")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("PlantUML source")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({ name: "Component copy 2" });
  });

  it("confirms before deleting", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByLabelText("Name");
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(writes()).toEqual([]);
    expect(screen.getByText(/not changed/)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Delete" }).at(-1) as HTMLElement);
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: "DELETE", url: "/api/templates/t1" });
  });

  it("shows the render error in the Preview card", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url === "/api/templates"
          ? json(200, templates)
          : url === "/api/render"
            ? json(400, { message: "Syntax Error line 2" })
            : json(200, []),
      ),
    );
    mount(<TemplatePage id="t1" />, "/templates/t1");
    expect(await screen.findByText("Syntax Error line 2")).toBeInTheDocument();
  });

  it("says so for an unknown id", async () => {
    mount(<TemplatePage id="zzz" />, "/templates/zzz");
    expect(await screen.findByText("This template does not exist.")).toBeInTheDocument();
  });
});

describe("Mermaid templates", () => {
  const theme = (format: string, preamble: string) => ({
    id: format,
    name: `${format} brand`,
    builtin: false,
    format,
    preamble,
    isDefault: true,
  });
  const mermaid = (over = {}) => ({
    ...tpl("t1", "Mine"),
    format: "mermaid",
    source: "flowchart LR\n  A --> B\n",
    ...over,
  });
  const format = () => screen.getByRole("combobox", { name: "Format" });
  beforeEach(() => drawMermaid.mockClear());

  it("shows the format, fixed, and previews in the browser with the default Mermaid theme", async () => {
    templates[1] = mermaid();
    const base = vi.mocked(fetch).getMockImplementation() as typeof fetch;
    vi.mocked(fetch).mockImplementation((url, init) =>
      url === "/api/themes"
        ? json(200, [theme("plantuml", "skinparam x"), theme("mermaid", "%% brand")])
        : base(url, init),
    );
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByLabelText("Name");
    expect(format()).toHaveTextContent("Mermaid");
    expect(format()).toBeDisabled();
    await waitFor(() =>
      expect(drawMermaid).toHaveBeenLastCalledWith(
        "flowchart LR\n  A --> B\n",
        expect.any(AbortSignal),
        "%% brand",
      ),
    );
    expect(await screen.findByAltText("Rendered template")).toBeInTheDocument();
    expect(calls.some((c) => c.url === "/api/render")).toBe(false);
  });

  it("creates a Mermaid diagram from it", async () => {
    templates[1] = mermaid();
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await userEvent.click(await screen.findByRole("button", { name: "New diagram from this" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({ format: "mermaid" });
  });

  it("makes it the default for Mermaid at once, keeping unsaved edits", async () => {
    templates[1] = mermaid();
    mount(<TemplatePage id="t1" />, "/templates/t1");
    const toggle = await screen.findByRole("switch", { name: "Default for new Mermaid diagrams" });
    fireEvent.change(screen.getByLabelText("Mermaid source"), { target: { value: "graph TD" } });
    templates[1] = mermaid({ isDefault: true });
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(writes()).toMatchObject([{ method: "PATCH", body: { isDefault: true } }]);
    expect(screen.getByLabelText("Mermaid source")).toHaveValue("graph TD");
  });

  it("has no default switch on a built-in, and duplicates it in its format", async () => {
    templates[0] = { ...tpl("component", "Component", true), format: "mermaid" };
    mount(<TemplatePage id="component" />, "/templates/component");
    await screen.findByLabelText("Name");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({ format: "mermaid" });
  });

  it("creates a Mermaid template from /templates/new?format=mermaid", async () => {
    window.history.pushState({}, "", "/templates/new?format=mermaid");
    mount(<NewTemplate />, "/templates/new?format=mermaid");
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({
      format: "mermaid",
      source: expect.stringMatching(/^flowchart/),
    });
    await act(async () => {});
    window.history.pushState({}, "", "/");
  });
});

describe("TemplatePage on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === MOBILE_QUERY,
      addEventListener() {},
      removeEventListener() {},
    }));
  });
  const openDetails = () => userEvent.click(screen.getByRole("button", { name: "Details" }));
  const more = async (item: string) => {
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: item }));
  };

  it("collapses the details to a row and still saves", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByRole("heading", { name: "Mine" });
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    await openDetails();
    expect(screen.getByLabelText("Name")).toHaveValue("Mine");
    editSource("changed");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(dirtyCalls.at(-1)).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
    expect(writes()[0]?.body).toMatchObject({ source: "changed" });
  });

  it("opens the details to show a name conflict", async () => {
    conflictOnPatch = true;
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByRole("heading", { name: "Mine" });
    editSource("changed");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("A template with this name already exists")).toBeInTheDocument();
  });

  it("keeps Delete and New diagram from this in a menu", async () => {
    mount(<TemplatePage id="t1" />, "/templates/t1");
    await screen.findByRole("heading", { name: "Mine" });
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await more("Delete");
    expect(screen.getByText(/not changed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await more("New diagram from this");
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: "POST", url: "/api/diagrams" });
  });

  it("offers Duplicate and no Save for a built-in", async () => {
    mount(<TemplatePage id="component" />, "/templates/component");
    await screen.findByRole("heading", { name: "Component" });
    expect(screen.getByRole("button", { name: "Duplicate" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });
});

describe("NewTemplate", () => {
  it("creates a template under a free name", async () => {
    templates.push(tpl("x", "New template"));
    mount(<NewTemplate />, "/templates/new");
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({ name: "New template 2", format: "plantuml" });
    await act(async () => {});
  });
});
