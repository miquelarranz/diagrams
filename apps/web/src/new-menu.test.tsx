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
function mockApi(diagrams: unknown[] = []) {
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
      if (url.endsWith("/templates"))
        return json(
          200,
          STARTER_TEMPLATES.map((t) => ({ ...t, builtin: true })),
        );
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
    await userEvent.click(await screen.findByRole("menuitem", { name: "New diagram" }));
    await userEvent.type(await screen.findByLabelText("New diagram name"), "Flow{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/diagrams",
        body: { title: "Flow", folderId: null },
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
        body: { title: tpl?.title, folderId: null, source: tpl?.source },
      }),
    );
    await waitFor(() => expect(window.location.pathname).toBe(`/d/${D1}`));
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
    expect(await screen.findByLabelText("New diagram name")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "From template" }));
    expect(await screen.findByRole("menuitem", { name: tpl?.name ?? "" })).toBeInTheDocument();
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
