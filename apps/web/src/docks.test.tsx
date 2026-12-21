import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Docks } from "./docks";

const theme = (id: string, name: string, builtin: boolean, isDefault = false) => ({
  id,
  name,
  builtin,
  format: "plantuml",
  preamble: "",
  isDefault,
  createdAt: "",
  updatedAt: "",
});

function setup(themes: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(themes));
  const onNavigate = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Docks onNavigate={onNavigate} />
    </QueryClientProvider>,
  );
  return onNavigate;
}
const ok = (body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body)));

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("Docks", () => {
  it("starts collapsed, shows counts and announces expanded state", async () => {
    setup(ok([theme("plain", "Plain", true), theme("a", "Mine", false, true)]));
    const themes = screen.getByRole("button", { name: /Themes/ });
    expect(themes).toHaveAttribute("aria-expanded", "false");
    expect(await screen.findByText("2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Templates/ })).toHaveTextContent("3");
    await userEvent.click(themes);
    expect(themes).toHaveAttribute("aria-expanded", "true");
  });

  it("remembers the open state across mounts", async () => {
    setup(ok([]));
    await userEvent.click(screen.getByRole("button", { name: /Templates/ }));
    expect(localStorage.getItem("diagrams:dock:templates")).toBe("1");
  });

  it("restores the open state from the browser", () => {
    localStorage.setItem("diagrams:dock:themes", "1");
    setup(ok([]));
    expect(screen.getByRole("button", { name: /Themes/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("groups themes, marks the default and navigates", async () => {
    const nav = setup(ok([theme("plain", "Plain", true), theme("a", "Mine", false, true)]));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    expect(await screen.findByText("Built-in")).toBeInTheDocument();
    expect(screen.getByText("Yours")).toBeInTheDocument();
    expect(screen.getByText("default")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Mine/ }));
    expect(nav).toHaveBeenCalledWith("/themes/a");
    await userEvent.click(screen.getByRole("button", { name: "New theme" }));
    expect(nav).toHaveBeenCalledWith("/themes/new");
  });

  it("shows only the New link under Yours when there are no custom themes", async () => {
    setup(ok([theme("plain", "Plain", true)]));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    expect(await screen.findByRole("button", { name: "New theme" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Plain|New theme/ })).toHaveLength(2);
  });

  it("lists the starter templates and navigates", async () => {
    const nav = setup(ok([]));
    await userEvent.click(screen.getByRole("button", { name: /Templates/ }));
    await userEvent.click(screen.getByRole("button", { name: "Sequence" }));
    expect(nav).toHaveBeenCalledWith("/templates/sequence");
    await userEvent.click(screen.getByRole("button", { name: "New template" }));
    expect(nav).toHaveBeenCalledWith("/templates/new");
  });

  it("shows loading and error states without breaking", async () => {
    setup(() => new Promise(() => {}));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("shows an error when loading fails", async () => {
    setup(() => Promise.resolve(new Response("{}", { status: 500 })));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not load"));
    expect(screen.getByRole("button", { name: /Templates/ })).toBeInTheDocument();
  });
});
