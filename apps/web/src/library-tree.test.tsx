import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));
const F1 = "11111111-1111-4111-8111-111111111111";
const D1 = "22222222-2222-4222-8222-222222222222";
const ts = { createdAt: "", updatedAt: "" };
const folder = { id: F1, parentId: null, name: "Work", ...ts };
const diagram = {
  id: D1,
  folderId: null,
  title: "Login flow",
  format: "plantuml",
  version: 1,
  themeId: null,
  ...ts,
};

type Calls = { method: string; url: string; body: unknown }[];
function mockApi(
  opts: {
    folders?: unknown;
    diagrams?: unknown;
    extra?: (m: string, u: string) => Promise<Response> | undefined;
  } = {},
) {
  const calls: Calls = [];
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const extra = opts.extra?.(method, url);
    if (extra) return extra;
    if (url.endsWith("/auth/me")) return json(200, { id: "u", username: "ada" });
    if (url.endsWith("/folders")) return json(200, opts.folders ?? []);
    if (url.endsWith("/diagrams")) return json(200, opts.diagrams ?? []);
    if (url.endsWith("/themes")) return json(200, []);
    if (url.endsWith("/templates")) return json(200, []);
    return json(200, {});
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  document.documentElement.classList.remove("dark");
});
afterEach(() => vi.unstubAllGlobals());

describe("library tree", () => {
  it("shows an empty state that explains how to create the first diagram", async () => {
    mockApi();
    render(<App />);
    expect(await screen.findByText(/create your first diagram/i)).toBeInTheDocument();
  });

  it("shows a loading state, then the tree", async () => {
    mockApi({ folders: [folder], diagrams: [diagram] });
    render(<App />);
    expect(await screen.findByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText("Work")).toBeInTheDocument();
    expect(screen.getByText("Login flow")).toBeInTheDocument();
  });

  it("shows an error with a retry", async () => {
    let fail = true;
    mockApi({
      extra: (m, u) =>
        fail && u.endsWith("/folders") && m === "GET"
          ? json(500, { error: "boom", message: "database down" })
          : undefined,
    });
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("database down");
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/create your first diagram/i)).toBeInTheDocument();
  });

  it("creates a diagram inside a folder", async () => {
    const calls = mockApi({ folders: [folder] });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "New diagram in Work" }));
    await userEvent.type(screen.getByLabelText("New diagram name"), "Seq{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/diagrams",
        body: { title: "Seq", folderId: F1, format: "plantuml" },
      }),
    );
  });

  it("shows the + and menu actions for a folder, reachable by keyboard", async () => {
    mockApi({ folders: [folder] });
    render(<App />);
    const plus = await screen.findByRole("button", { name: "New diagram in Work" });
    plus.focus();
    expect(plus).toHaveFocus();
    expect(screen.getByRole("button", { name: "Actions for Work" })).toBeInTheDocument();
    expect(screen.queryByText("Library")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New folder in the library/ })).toBeNull();
  });

  it("opens the diagram it creates in a folder", async () => {
    mockApi({
      folders: [folder],
      extra: (m, u) =>
        m === "POST" && u === "/api/diagrams" ? json(201, { ...diagram, id: D1 }) : undefined,
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "New diagram in Work" }));
    await userEvent.type(screen.getByLabelText("New diagram name"), "Seq{Enter}");
    await waitFor(() => expect(window.location.pathname).toBe(`/d/${D1}`));
  });

  it("shows the number of direct children on a collapsed folder", async () => {
    mockApi({ folders: [folder], diagrams: [{ ...diagram, folderId: F1 }] });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Collapse Work" }));
    expect(screen.getByTitle("1 items")).toHaveTextContent("1");
  });

  it("cancels a rename with Escape", async () => {
    const calls = mockApi({ folders: [folder] });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Work" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    await userEvent.type(screen.getByLabelText("Rename Work"), "2{Escape}");
    expect(screen.queryByLabelText("Rename Work")).toBeNull();
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("renames a diagram through a versioned save", async () => {
    const calls = mockApi({
      diagrams: [diagram],
      extra: (m, u) =>
        m === "GET" && u.endsWith(`/diagrams/${D1}`)
          ? json(200, { ...diagram, version: 4, source: "" })
          : undefined,
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Login flow" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const input = screen.getByLabelText("Rename Login flow");
    await userEvent.clear(input);
    await userEvent.type(input, "Sign in{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "PUT",
        url: `/api/diagrams/${D1}`,
        body: { expectedVersion: 4, title: "Sign in" },
      }),
    );
  });

  it("moves a diagram into a folder by drag and drop", async () => {
    const calls = mockApi({ folders: [folder], diagrams: [diagram] });
    render(<App />);
    const row = (await screen.findByText("Login flow")).closest("li") as HTMLElement;
    fireEvent.dragStart(row);
    fireEvent.drop(screen.getByTestId("folder-Work"));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: `/api/diagrams/${D1}/move`,
        body: { folderId: F1 },
      }),
    );
  });

  it("refuses to drop a folder into itself", async () => {
    const calls = mockApi({ folders: [folder] });
    render(<App />);
    const row = await screen.findByTestId("folder-Work");
    fireEvent.dragStart(row);
    fireEvent.drop(row);
    expect(await screen.findByRole("alert")).toHaveTextContent(/cannot be moved into itself/);
    expect(calls.some((c) => c.url.endsWith("/move"))).toBe(false);
  });

  it("moves a nested diagram back to the root", async () => {
    const calls = mockApi({ folders: [folder], diagrams: [{ ...diagram, folderId: F1 }] });
    render(<App />);
    const row = (await screen.findByText("Login flow")).closest("li") as HTMLElement;
    fireEvent.dragStart(row);
    fireEvent.drop(screen.getByRole("list", { name: "Diagram tree" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: `/api/diagrams/${D1}/move`,
        body: { folderId: null },
      }),
    );
  });

  it("deletes a diagram only after the dialog is confirmed", async () => {
    const calls = mockApi({ diagrams: [diagram] });
    render(<App />);
    const open = async () => {
      await userEvent.click(await screen.findByRole("button", { name: "Actions for Login flow" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    };
    await open();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(/Login flow/);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "DELETE",
        url: `/api/diagrams/${D1}`,
        body: undefined,
      }),
    );
  });

  it("names a non-empty folder in the dialog and deletes only after confirming", async () => {
    const calls = mockApi({
      folders: [folder],
      diagrams: [{ ...diagram, folderId: F1 }],
      extra: (m, u) =>
        m === "DELETE" && u === `/api/folders/${F1}`
          ? json(409, { error: "folder_not_empty", message: "folder is not empty" })
          : undefined,
    });
    render(<App />);
    const open = async () => {
      await userEvent.click(await screen.findByRole("button", { name: "Actions for Work" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    };
    await open();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent('"Work"');
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "DELETE",
        url: `/api/folders/${F1}?confirm=true`,
        body: undefined,
      }),
    );
  });

  it("asks again when an empty-looking folder turns out to be non-empty", async () => {
    const calls = mockApi({
      folders: [folder],
      extra: (m, u) =>
        m === "DELETE" && u === `/api/folders/${F1}`
          ? json(409, { error: "folder_not_empty", message: "folder is not empty" })
          : undefined,
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Work" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(/is not empty/);
    expect(calls.some((c) => c.url.includes("confirm=true"))).toBe(false);
  });

  it("shows the API error when an action fails", async () => {
    mockApi({
      folders: [folder],
      extra: (m, u) =>
        m === "PATCH"
          ? json(404, { error: "not_found", message: "not found" })
          : u === "x"
            ? undefined
            : undefined,
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Work" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    await userEvent.type(screen.getByLabelText("Rename Work"), "2{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("not found");
  });
});

describe("theme toggle", () => {
  it("toggles the .dark class on <html> and remembers it", async () => {
    mockApi();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Dark mode" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("diagrams_theme")).toBe("dark");
    // the switch keeps the menu open
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Dark mode" }));
    expect(document.documentElement).not.toHaveClass("dark");
  });
});

describe("format tags", () => {
  const D2 = "33333333-3333-4333-8333-333333333333";
  const flow = { ...diagram, id: D2, title: "Order pipeline", format: "mermaid" };

  it("shows each diagram's format once the user has a non-PlantUML diagram", async () => {
    mockApi({ diagrams: [diagram, flow] });
    render(<App />);
    const tree = await screen.findByRole("list", { name: "Diagram tree" });
    expect(within(tree).getByRole("button", { name: "Login flow PlantUML" })).toBeInTheDocument();
    expect(
      within(tree).getByRole("button", { name: "Order pipeline Mermaid" }),
    ).toBeInTheDocument();
  });

  it("shows no tag when every diagram is PlantUML", async () => {
    mockApi({ diagrams: [diagram] });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Login flow" })).toBeInTheDocument();
    expect(screen.queryByText("PlantUML")).toBeNull();
  });

  it("creates a diagram inside a folder with the last used format", async () => {
    localStorage.setItem("diagrams:format", "mermaid");
    const calls = mockApi({ folders: [folder] });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "New diagram in Work" }));
    await userEvent.type(screen.getByLabelText("New diagram name"), "Seq{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/diagrams",
        body: { title: "Seq", folderId: F1, format: "mermaid" },
      }),
    );
  });
});
