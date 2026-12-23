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

const builtinTemplates = [
  ["component", "Component"],
  ["sequence", "Sequence"],
  ["flow", "Flow"],
].map(([id, name]) => ({ id, name, builtin: true, format: "plantuml", title: name, source: "" }));
let userTemplates: unknown[] = [];

function setup(themes: () => Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url.endsWith("/templates")
        ? Promise.resolve(new Response(JSON.stringify([...builtinTemplates, ...userTemplates])))
        : themes(),
    ),
  );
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

beforeEach(() => {
  localStorage.clear();
  userTemplates = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("Docks", () => {
  it("starts collapsed, shows counts and announces expanded state", async () => {
    setup(ok([theme("plain", "Plain", true), theme("a", "Mine", false, true)]));
    const themes = screen.getByRole("button", { name: /Themes/ });
    expect(themes).toHaveAttribute("aria-expanded", "false");
    expect(await screen.findByText("2")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Templates/ })).toHaveTextContent("3"),
    );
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
    await userEvent.click(await screen.findByRole("menuitem", { name: "PlantUML theme" }));
    expect(nav).toHaveBeenCalledWith("/themes/new");
    await userEvent.click(screen.getByRole("button", { name: "New theme" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mermaid theme" }));
    expect(nav).toHaveBeenCalledWith("/themes/new?format=mermaid");
  });

  it("tells Mermaid themes apart from PlantUML ones of the same name", async () => {
    setup(ok([theme("plain", "Plain", true), { ...theme("m", "Plain", true), format: "mermaid" }]));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    const [puml, mermaid] = await screen.findAllByRole("button", { name: /^Plain/ });
    expect(puml).not.toHaveTextContent("Mermaid");
    expect(mermaid).toHaveTextContent("Mermaid");
  });

  it("shows only the New link under Yours when there are no custom themes", async () => {
    setup(ok([theme("plain", "Plain", true)]));
    await userEvent.click(screen.getByRole("button", { name: /Themes/ }));
    expect(await screen.findByRole("button", { name: "New theme" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Plain|New theme/ })).toHaveLength(2);
  });

  it("lists built-in and own templates and navigates", async () => {
    userTemplates = [{ ...builtinTemplates[0], id: "u1", name: "Mine", builtin: false }];
    const nav = setup(ok([]));
    await userEvent.click(screen.getByRole("button", { name: /Templates/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Sequence" }));
    expect(nav).toHaveBeenCalledWith("/templates/sequence");
    await userEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(nav).toHaveBeenCalledWith("/templates/u1");
    await userEvent.click(screen.getByRole("button", { name: "New template" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "PlantUML template" }));
    expect(nav).toHaveBeenCalledWith("/templates/new");
    await userEvent.click(screen.getByRole("button", { name: "New template" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mermaid template" }));
    expect(nav).toHaveBeenCalledWith("/templates/new?format=mermaid");
  });

  it("tags Mermaid templates and marks the defaults", async () => {
    userTemplates = [
      {
        ...builtinTemplates[0],
        id: "m",
        name: "Mine",
        builtin: false,
        format: "mermaid",
        isDefault: true,
      },
    ];
    setup(ok([]));
    await userEvent.click(screen.getByRole("button", { name: /Templates/ }));
    const mine = await screen.findByRole("button", { name: /^Mine/ });
    expect(mine).toHaveTextContent("Mermaid");
    expect(mine).toHaveTextContent("default");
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
