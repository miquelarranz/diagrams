import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemesPanel } from "./themes-panel";

const ts = { createdAt: "", updatedAt: "" };
const theme = (id: string, name: string, isDefault = false) => ({
  id,
  name,
  format: "plantuml",
  preamble: "skinparam shadowing false",
  isDefault,
  ...ts,
});
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));

function mockApi(
  list: unknown[],
  onWrite?: (m: string, u: string, b: unknown) => Response | undefined,
) {
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, body });
      if (url.endsWith("/render")) return Promise.resolve(new Response("<svg/>"));
      const custom = method === "GET" ? undefined : onWrite?.(method, url, body);
      if (custom) return Promise.resolve(custom);
      if (method === "GET" && url.endsWith("/themes")) return json(200, list);
      return json(200, theme("n", "New theme"));
    }),
  );
  return calls;
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ThemesPanel />
    </QueryClientProvider>,
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("ThemesPanel", () => {
  it("lists themes and marks the default", async () => {
    mockApi([theme("a", "Day", true), theme("b", "Night")]);
    mount();
    expect(await screen.findByText("Day (default)")).toBeInTheDocument();
    expect(screen.getByText("Night")).toBeInTheDocument();
  });

  it("shows built-in themes without edit or default controls", async () => {
    mockApi([{ ...theme("plain", "Plain"), builtin: true }, theme("a", "Day")]);
    mount();
    expect(await screen.findByText("Plain (built-in)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Make default: Plain")).toBeNull();
    expect(screen.getByLabelText("Make default: Day")).toBeInTheDocument();
  });

  it("makes a theme the default", async () => {
    const calls = mockApi([theme("a", "Day", true), theme("b", "Night")]);
    mount();
    await userEvent.click(await screen.findByLabelText("Make default: Night"));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "PATCH",
        url: "/api/themes/b",
        body: { isDefault: true },
      }),
    );
  });

  it("edits the preamble with a live sample rendered from the typed text", async () => {
    const calls = mockApi([theme("a", "Day")]);
    mount();
    await userEvent.click(await screen.findByText("Day"));
    fireEvent.change(screen.getByLabelText("Theme preamble"), {
      target: { value: "skinparam X 1" },
    });
    expect(await screen.findByAltText("Theme sample", {}, { timeout: 2000 })).toBeInTheDocument();
    const render = calls.filter((c) => c.url.endsWith("/render")).at(-1);
    expect(render?.body).toMatchObject({ preamble: "skinparam X 1" });
    await userEvent.click(screen.getByText("Save theme"));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "PATCH",
        url: "/api/themes/a",
        body: { name: "Day", preamble: "skinparam X 1" },
      }),
    );
  });

  it("shows the refusal when deleting a theme that diagrams use", async () => {
    mockApi([theme("a", "Day")], (m) =>
      m === "DELETE"
        ? new Response(
            JSON.stringify({ error: "theme_in_use", message: "theme is used by 2 diagrams" }),
            { status: 409 },
          )
        : undefined,
    );
    mount();
    await userEvent.click(await screen.findByText("Day"));
    await userEvent.click(screen.getByText("Delete theme"));
    expect(await screen.findByRole("alert")).toHaveTextContent("theme is used by 2 diagrams");
  });
});
