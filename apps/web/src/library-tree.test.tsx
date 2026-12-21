import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    return json(200, {});
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

beforeEach(() => {
  localStorage.clear();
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

  it("creates a folder", async () => {
    const calls = mockApi();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "New folder in the library" }));
    await userEvent.type(screen.getByLabelText("New folder name"), "Docs{Enter}");
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        url: "/api/folders",
        body: { name: "Docs", parentId: null },
      }),
    );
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
        body: { title: "Seq", folderId: F1 },
      }),
    );
  });

  it("creates a diagram from a starter template with its house-style source", async () => {
    const calls = mockApi({ folders: [folder] });
    render(<App />);
    await userEvent.selectOptions(
      await screen.findByLabelText("New diagram from template in Work"),
      "sequence",
    );
    await userEvent.type(screen.getByLabelText("New diagram name"), "Calls{Enter}");
    await waitFor(() => {
      const post = calls.find((c) => c.method === "POST" && c.url === "/api/diagrams");
      expect(post?.body).toMatchObject({ title: "Calls", folderId: F1 });
      expect(((post?.body ?? {}) as { source: string }).source).toContain(
        "skinparam sequenceMessageAlign center",
      );
    });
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
    await userEvent.click(await screen.findByRole("button", { name: "Rename Login flow" }));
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

  it("deletes a diagram after confirmation, and not when declined", async () => {
    const calls = mockApi({ diagrams: [diagram] });
    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    render(<App />);
    const del = await screen.findByRole("button", { name: "Delete Login flow" });
    await userEvent.click(del);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await userEvent.click(del);
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "DELETE",
        url: `/api/diagrams/${D1}`,
        body: undefined,
      }),
    );
    confirm.mockRestore();
  });

  it("asks before deleting a non-empty folder, then confirms with the API", async () => {
    const calls = mockApi({
      folders: [folder],
      extra: (m, u) =>
        m === "DELETE" && u === `/api/folders/${F1}`
          ? json(409, { error: "folder_not_empty", message: "folder is not empty" })
          : undefined,
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete Work" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "DELETE",
        url: `/api/folders/${F1}?confirm=true`,
        body: undefined,
      }),
    );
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
    await userEvent.click(await screen.findByRole("button", { name: "Rename Work" }));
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
