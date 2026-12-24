import { STARTER_TEMPLATES } from "@diagrams/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));
const D1 = "22222222-2222-4222-8222-222222222222";
const ts = { createdAt: "", updatedAt: "" };
const diagram = {
  id: D1,
  folderId: null,
  title: "Login flow",
  format: "plantuml",
  version: 1,
  themeId: null,
  ...ts,
};
const tpl = STARTER_TEMPLATES[0];

type Call = { method: string; url: string; body: unknown };
const builtins = STARTER_TEMPLATES.map((t) => ({ ...t, builtin: true }));
const plantumlBuiltins = builtins.filter((t) => t.format === "plantuml");

function mockApi(diagrams: unknown[] = [], templates: unknown[] = builtins) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith("/auth/me")) return json(200, { id: "u", username: "ada" });
      if (url.endsWith("/folders") && method === "POST") return json(201, {});
      if (url.endsWith("/folders")) return json(200, []);
      if (url.endsWith("/diagrams") && method === "POST") return json(201, diagram);
      if (url.endsWith("/diagrams")) return json(200, diagrams);
      if (url.endsWith(`/diagrams/${D1}`) && method === "DELETE") return json(204, null);
      if (url.endsWith(`/diagrams/${D1}`))
        return json(200, { ...diagram, source: "@startuml\n@enduml" });
      if (url.endsWith("/themes")) return json(200, []);
      if (url.endsWith("/templates")) return json(200, templates);
      if (url.includes("/search")) return json(200, []);
      return json(200, {});
    }),
  );
  return calls;
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => vi.unstubAllGlobals());

const openNew = async () => userEvent.click(await screen.findByRole("button", { name: "New" }));

describe("New menu", () => {
  it("creates a root diagram from an inline field on Enter", async () => {
    const calls = mockApi();
    render(<App />);
    await openNew();
    await userEvent.click(await screen.findByRole("menuitem", { name: "PlantUML" }));
    await userEvent.type(await screen.findByLabelText("New diagram name"), "Flow{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/diagrams",
        body: { title: "Flow", folderId: null, format: "plantuml" },
      }),
    );
    await waitFor(() => expect(window.location.pathname).toBe(`/d/${D1}`));
  });

  it("creates a root folder, and Escape cancels", async () => {
    const calls = mockApi();
    render(<App />);
    await openNew();
    await userEvent.click(await screen.findByRole("menuitem", { name: "New folder" }));
    await userEvent.type(await screen.findByLabelText("New folder name"), "Work{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/folders",
        body: { name: "Work", parentId: null },
      }),
    );
    await openNew();
    await userEvent.click(await screen.findByRole("menuitem", { name: "New folder" }));
    await userEvent.type(await screen.findByLabelText("New folder name"), "Nope{Escape}");
    expect(screen.queryByLabelText("New folder name")).toBeNull();
    expect(calls.filter((c) => c.method === "POST" && c.url === "/api/folders")).toHaveLength(1);
  });

  it("creates a diagram from a template with its title and source, and opens it", async () => {
    const calls = mockApi();
    render(<App />);
    await openNew();
    await userEvent.click(await screen.findByRole("menuitem", { name: tpl?.name ?? "" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/diagrams",
        body: { title: tpl?.title, folderId: null, format: "plantuml", source: tpl?.source },
      }),
    );
    await waitFor(() => expect(window.location.pathname).toBe(`/d/${D1}`));
  });

  it("creates a Mermaid diagram from a Mermaid template", async () => {
    const calls = mockApi();
    render(<App />);
    await openNew();
    const mermaid = STARTER_TEMPLATES.find((t) => t.id === "mermaid-flow");
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Mermaid" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Flow" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/diagrams",
        body: {
          title: mermaid?.title,
          folderId: null,
          format: "mermaid",
          source: mermaid?.source,
        },
      }),
    );
  });

  it("opens the Templates section from Manage templates…", async () => {
    mockApi();
    render(<App />);
    await openNew();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Manage templates…" }));
    expect(window.location.pathname).toBe("/templates");
    expect(await screen.findByRole("heading", { name: "Templates" })).toBeInTheDocument();
  });

  it("opens the search palette from the search button", async () => {
    mockApi();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Search" }));
    expect(await screen.findByPlaceholderText(/Search diagrams/)).toBeInTheDocument();
  });
});

describe("empty state", () => {
  it("offers New diagram and From template when nothing is open", async () => {
    mockApi();
    render(<App />);
    expect(await screen.findByText("No diagram open")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New diagram" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "PlantUML" }));
    expect(await screen.findByLabelText("New diagram name")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "From template" }));
    expect(await screen.findByRole("menuitem", { name: tpl?.name ?? "" })).toBeInTheDocument();
  });

  it("gives focus back to New diagram when its menu is closed with Escape", async () => {
    mockApi();
    render(<App />);
    const button = await screen.findByRole("button", { name: "New diagram" });
    await userEvent.click(button);
    await screen.findByRole("menuitem", { name: "Mermaid" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("shows again after the open diagram is deleted", async () => {
    window.history.replaceState(null, "", `/d/${D1}`);
    mockApi([diagram]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Login flow" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No diagram open")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });
});

const mermaidTemplate = {
  id: "mine",
  name: "My flowchart",
  format: "mermaid",
  title: "Flowchart",
  source: "flowchart LR\n  a --> b\n",
  builtin: false,
};

describe("diagram format", () => {
  const posted = (calls: Call[]) =>
    calls.filter((c) => c.method === "POST" && c.url === "/api/diagrams").map((c) => c.body);

  it("creates a Mermaid diagram from the menu and marks Mermaid as last used", async () => {
    const calls = mockApi();
    render(<App />);
    await openNew();
    expect(screen.queryByText("Last used")).toBeNull();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mermaid" }));
    await userEvent.type(await screen.findByLabelText("New diagram name"), "Flow{Enter}");
    await waitFor(() =>
      expect(posted(calls)).toEqual([{ title: "Flow", folderId: null, format: "mermaid" }]),
    );
    await openNew();
    expect(await screen.findByRole("menuitem", { name: /Mermaid/ })).toHaveTextContent("Last used");
    expect(screen.getByRole("menuitem", { name: /PlantUML/ })).not.toHaveTextContent("Last used");
    // The template switch starts on the remembered format.
    expect(screen.getByRole("menuitemradio", { name: "Mermaid" })).toBeChecked();
  });

  it("creates a Mermaid diagram from the empty state", async () => {
    const calls = mockApi();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "New diagram" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mermaid" }));
    await userEvent.type(await screen.findByLabelText("New diagram name"), "Flow{Enter}");
    await waitFor(() =>
      expect(posted(calls)).toEqual([{ title: "Flow", folderId: null, format: "mermaid" }]),
    );
  });

  it("offers only the chosen format's templates, keeping the menu open on a switch", async () => {
    const calls = mockApi([], [...plantumlBuiltins, mermaidTemplate]);
    render(<App />);
    await openNew();
    expect(await screen.findByRole("menuitem", { name: "Component" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "My flowchart" })).toBeNull();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Mermaid" }));
    expect(screen.queryByRole("menuitem", { name: "Component" })).toBeNull();
    // Looking is not choosing: nothing is remembered until a diagram is made.
    expect(screen.queryByText("Last used")).toBeNull();
    await userEvent.click(screen.getByRole("menuitem", { name: "My flowchart" }));
    await waitFor(() =>
      expect(posted(calls)).toEqual([
        {
          title: "Flowchart",
          folderId: null,
          source: mermaidTemplate.source,
          format: "mermaid",
        },
      ]),
    );
    await openNew();
    expect(await screen.findByRole("menuitem", { name: /Mermaid.*Last used/ })).toBeInTheDocument();
  });

  it("says so when the chosen format has no template", async () => {
    mockApi([], plantumlBuiltins);
    render(<App />);
    await openNew();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Mermaid" }));
    expect(screen.getByText("No Mermaid templates yet")).toBeInTheDocument();
  });
});
