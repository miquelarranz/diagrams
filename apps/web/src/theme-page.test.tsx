import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";

const ts = { createdAt: "", updatedAt: "" };
const own = (id: string, name: string, isDefault = false) => ({
  id,
  name,
  format: "plantuml",
  preamble: "skinparam shadowing false",
  isDefault,
  builtin: false,
  ...ts,
});
const plain = {
  id: "plain",
  name: "Plain",
  format: "plantuml",
  preamble: "!theme plain",
  isDefault: false,
  builtin: true,
  ...ts,
};
const diagram = (id: string, themeId: string | null) => ({
  id,
  folderId: null,
  title: id,
  format: "plantuml",
  version: 1,
  themeId,
  ...ts,
});
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));

type Call = { method: string; url: string; body: unknown };
function setup(
  path: string,
  opts: {
    themes?: unknown[];
    diagrams?: unknown[];
    write?: (c: Call) => Promise<Response> | undefined;
    render?: () => Promise<Response>;
  } = {},
) {
  const themes = (opts.themes ?? [plain, own("a", "Brand blue", true), own("b", "Print")]) as {
    id: string;
  }[];
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      const call = { method, url, body };
      calls.push(call);
      if (url.endsWith("/auth/me")) return json(200, { id: "1", username: "ada" });
      if (url.endsWith("/health")) return json(200, { mode: "hosted" });
      if (url.endsWith("/render"))
        return opts.render?.() ?? Promise.resolve(new Response("<svg/>"));
      if (method !== "GET") {
        const custom = opts.write?.(call);
        if (custom) return custom;
        if (method === "PATCH") {
          const i = themes.findIndex((t) => url.endsWith(`/themes/${t.id}`));
          const next = { ...themes[i], ...(body as object) } as { id: string };
          themes[i] = next;
          return json(200, next);
        }
        if (method === "DELETE") return json(204, null);
        return json(200, {
          ...own("a", String((body as { name?: string })?.name ?? "x")),
          id: "copy",
        });
      }
      if (url.endsWith("/themes")) return json(200, themes);
      if (url.endsWith("/diagrams")) return json(200, opts.diagrams ?? []);
      return json(200, []);
    }),
  );
  window.history.pushState({}, "", path);
  render(<App />);
  return calls;
}

beforeEach(() => {
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

const preamble = () => screen.findByLabelText("Theme preamble");

describe("theme page", () => {
  it("shows the theme, the used-by count and keeps edits unsaved until Save", async () => {
    const calls = setup("/themes/a", {
      diagrams: [diagram("d1", "a"), diagram("d2", "a"), diagram("d3", null)],
    });
    expect(await screen.findByRole("heading", { name: "Brand blue" })).toBeInTheDocument();
    expect(await screen.findByText("Used by 2 diagrams")).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    fireEvent.change(await preamble(), { target: { value: "skinparam shadowing true" } });
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.url.endsWith("/render") &&
            (c.body as { preamble?: string }).preamble === "skinparam shadowing true",
        ),
      ).toBe(true),
    );
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({
        name: "Brand blue",
        preamble: "skinparam shadowing true",
      }),
    );
  });

  it("asks before leaving with unsaved edits, and not when nothing changed", async () => {
    setup("/themes/a");
    await screen.findByRole("heading", { name: "Brand blue" });
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Print" }));
    await waitFor(() => expect(window.location.pathname).toBe("/themes/b"));

    fireEvent.change(await preamble(), { target: { value: "changed" } });
    await userEvent.click(screen.getByRole("button", { name: /Brand blue/ }));
    expect(await screen.findByText("Discard unsaved changes?")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/themes/b");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(window.location.pathname).toBe("/themes/b");
    await userEvent.click(screen.getByRole("button", { name: /Brand blue/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    await waitFor(() => expect(window.location.pathname).toBe("/themes/a"));
  });

  it("does not ask after saving", async () => {
    setup("/themes/b");
    fireEvent.change(await preamble(), { target: { value: "changed" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved"));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Brand blue/ }));
    await waitFor(() => expect(window.location.pathname).toBe("/themes/a"));
    expect(screen.queryByText("Discard unsaved changes?")).not.toBeInTheDocument();
  });

  it("turns on the default through the API", async () => {
    const calls = setup("/themes/b");
    await screen.findByRole("heading", { name: "Print" });
    await userEvent.click(screen.getByRole("switch", { name: "Default for new diagrams" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ isDefault: true }),
    );
  });

  it("opens a built-in read-only and duplicates it", async () => {
    const calls = setup("/themes/plain");
    expect(await screen.findByRole("heading", { name: "Plain" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Theme preamble")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toEqual({
        name: "Plain copy",
        format: "plantuml",
        preamble: "!theme plain",
        isDefault: false,
      }),
    );
    await waitFor(() => expect(window.location.pathname).toBe("/themes/copy"));
  });

  it("shows the in-use conflict and deletes nothing", async () => {
    setup("/themes/a", {
      write: () =>
        json(409, {
          error: "theme_in_use",
          message: "theme is used by 2 diagrams; change it first",
        }),
    });
    await screen.findByRole("heading", { name: "Brand blue" });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete theme" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("theme is used by 2 diagrams");
    expect(window.location.pathname).toBe("/themes/a");
  });

  it("deletes an unused theme after confirming and goes back to the empty state", async () => {
    const calls = setup("/themes/a");
    await screen.findByRole("heading", { name: "Brand blue" });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await userEvent.click(await screen.findByRole("button", { name: "Delete theme" }));
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(calls.find((c) => c.method === "DELETE")?.url).toMatch(/\/themes\/a$/);
  });

  it("refuses an empty name and an over-long preamble without saving", async () => {
    const calls = setup("/themes/b");
    const name = await screen.findByLabelText("Name");
    await userEvent.clear(name);
    fireEvent.change(await preamble(), { target: { value: "x" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    await userEvent.type(name, "Print");
    fireEvent.change(await preamble(), { target: { value: "x".repeat(20_001) } });
    expect(await screen.findByText(/Preamble is too long/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("shows a sample render error in the Live sample card", async () => {
    setup("/themes/b", {
      render: () => json(422, { error: "render_failed", message: "Syntax Error line 2" }),
    });
    expect(await screen.findByText("Syntax Error line 2")).toBeInTheDocument();
  });

  it("creates a theme on /themes/new and opens it", async () => {
    const calls = setup("/themes/new");
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ name: "New theme" }),
    );
    await waitFor(() => expect(window.location.pathname).toBe("/themes/copy"));
  });
});
