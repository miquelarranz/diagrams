import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";
import { MOBILE_QUERY } from "./use-mobile";

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);

const stamp = { createdAt: "", updatedAt: "" };
const diagram = {
  id: "d1",
  folderId: "f1",
  title: "Login flow",
  format: "plantuml",
  version: 1,
  themeId: null,
  ...stamp,
};
const folder = { id: "f1", parentId: null, name: "Product", ...stamp };
const theme = {
  id: "t1",
  name: "Brand blue",
  format: "plantuml",
  preamble: "",
  isDefault: false,
  builtin: true,
};
const template = {
  id: "p1",
  name: "Component",
  title: "Component",
  format: "plantuml",
  source: "@startuml\n@enduml\n",
  builtin: true,
};

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function stubApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/me")) return json(200, { id: "1", username: "miquel" });
      if (url.endsWith("/health")) return json(200, { status: "ok" });
      if (url.endsWith("/render")) return Promise.resolve(new Response("<svg/>"));
      if (url.endsWith("/folders")) return json(200, [folder]);
      if (url.endsWith("/diagrams") && (init?.method ?? "GET") === "GET") {
        return json(200, [diagram]);
      }
      if (url.endsWith("/diagrams/d1")) return json(200, { ...diagram, source: "a" });
      if (url.endsWith("/themes")) return json(200, [theme]);
      if (url.endsWith("/templates")) return json(200, [template]);
      return json(200, []);
    }),
  );
}

function stubWidth(mobile: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: mobile && query === MOBILE_QUERY,
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState(null, "", "/");
  stubApi();
});
afterEach(() => vi.unstubAllGlobals());

const menuButton = () => screen.findByRole("button", { name: "Open menu" });
const openDrawer = async () => {
  await userEvent.click(await menuButton());
  return screen.findByRole("dialog", { name: "Library" });
};
const closed = () =>
  waitFor(() => expect(screen.queryByRole("dialog", { name: "Library" })).not.toBeInTheDocument());

describe("desktop shell", () => {
  it("keeps the fixed sidebar and has no menu button", async () => {
    stubWidth(false);
    render(<App />);
    expect(await screen.findByRole("navigation", { name: "Library" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open menu" })).not.toBeInTheDocument();
  });
});

describe("mobile shell", () => {
  beforeEach(() => stubWidth(true));

  it("hides the sidebar behind a menu button that opens a drawer", async () => {
    render(<App />);
    await menuButton();
    expect(screen.queryByRole("navigation", { name: "Library" })).not.toBeInTheDocument();
    const drawer = await openDrawer();
    const inside = within(drawer);
    expect(inside.getByRole("button", { name: "New" })).toBeInTheDocument();
    expect(inside.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(await inside.findByText("Login flow")).toBeInTheDocument();
    expect(inside.getByRole("button", { name: /Themes/ })).toBeInTheDocument();
    expect(inside.getByRole("button", { name: /Templates/ })).toBeInTheDocument();
    expect(inside.getByRole("button", { name: "Account menu" })).toHaveTextContent("miquel");
    expect(drawer).toContainElement(document.activeElement as HTMLElement);
  });

  it("closes on Escape and returns focus to the menu button", async () => {
    render(<App />);
    await openDrawer();
    await userEvent.keyboard("{Escape}");
    await closed();
    await waitFor(async () => expect(await menuButton()).toHaveFocus());
  });

  it("closes on a scrim tap and on the close button", async () => {
    render(<App />);
    await openDrawer();
    await userEvent.click(screen.getByTestId("drawer-scrim"));
    await closed();
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole("button", { name: "Close menu" }));
    await closed();
  });

  it("closes and navigates when a diagram is chosen", async () => {
    render(<App />);
    const drawer = await openDrawer();
    await userEvent.click(await within(drawer).findByRole("button", { name: "Login flow" }));
    await closed();
    expect(window.location.pathname).toBe("/d/d1");
    expect(await screen.findByRole("heading", { name: "Login flow" })).toBeInTheDocument();
  });

  it("closes and navigates when a theme or a template is chosen", async () => {
    render(<App />);
    let drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole("button", { name: /Themes/ }));
    await userEvent.click(await within(drawer).findByRole("button", { name: "Brand blue" }));
    await closed();
    expect(window.location.pathname).toBe("/themes/t1");
    drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole("button", { name: /Templates/ }));
    await userEvent.click(await within(drawer).findByRole("button", { name: "Component" }));
    await closed();
    expect(window.location.pathname).toBe("/templates/p1");
  });

  it("keeps folders collapsed between openings", async () => {
    render(<App />);
    let drawer = await openDrawer();
    await userEvent.click(await within(drawer).findByRole("button", { name: "Collapse Product" }));
    await userEvent.keyboard("{Escape}");
    await closed();
    drawer = await openDrawer();
    expect(within(drawer).getByRole("button", { name: "Expand Product" })).toBeInTheDocument();
  });

  it("does not close when Escape cancels a rename", async () => {
    render(<App />);
    const drawer = await openDrawer();
    await userEvent.click(
      await within(drawer).findByRole("button", { name: "Actions for Product" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const field = await within(drawer).findByRole("textbox", { name: "Rename Product" });
    await userEvent.type(field, "{Escape}");
    expect(
      within(drawer).queryByRole("textbox", { name: "Rename Product" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Library" })).toBeInTheDocument();
  });

  it("swaps the drawer for the search palette", async () => {
    render(<App />);
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole("button", { name: "Search" }));
    await closed();
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveFocus());
  });

  it("opens the drawer with a name field for a new diagram from the empty state", async () => {
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "New diagram" }));
    const sheet = await screen.findByRole("dialog", { name: "New" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Blank PlantUML diagram" }));
    const drawer = await screen.findByRole("dialog", { name: "Library" });
    expect(
      await within(drawer).findByRole("textbox", { name: "New diagram name" }),
    ).toBeInTheDocument();
  });

  const openSheet = async () => {
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole("button", { name: "New" }));
    return screen.findByRole("dialog", { name: "New" });
  };

  it("opens New as a sheet with a format switch and 44 px controls", async () => {
    render(<App />);
    const sheet = await openSheet();
    await closed();
    const inside = within(sheet);
    const mermaid = inside.getByRole("radio", { name: "Mermaid" });
    expect(mermaid.className).toContain("min-h-11");
    expect(inside.getByRole("radio", { name: "PlantUML" })).toBeChecked();
    expect(await inside.findByRole("button", { name: "Component" })).toBeInTheDocument();
    await userEvent.click(mermaid);
    expect(inside.queryByRole("button", { name: "Component" })).toBeNull();
    for (const name of ["Blank Mermaid diagram", "New folder", "Manage templates…"]) {
      expect(inside.getByRole("button", { name }).className).toContain("min-h-13");
    }
  });

  it("creates a Mermaid diagram from the sheet, naming it in the drawer", async () => {
    const calls: unknown[] = [];
    const fetched = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation((url, init) => {
      if (init?.method === "POST" && String(url).endsWith("/diagrams")) {
        calls.push(JSON.parse(String(init.body)));
        return json(201, diagram);
      }
      return (fetched as typeof fetch)(url, init);
    });
    render(<App />);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole("radio", { name: "Mermaid" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Blank Mermaid diagram" }));
    const drawer = await screen.findByRole("dialog", { name: "Library" });
    const field = await within(drawer).findByRole("textbox", { name: "New diagram name" });
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.type(field, "Flow{Enter}");
    await waitFor(() =>
      expect(calls).toEqual([{ title: "Flow", folderId: null, format: "mermaid" }]),
    );
  });

  // On a slow machine the closing sheet's focus hand-back can run after the drawer has drawn.
  it("keeps the name field when the sheet hands focus back late", async () => {
    render(<App />);
    const sheet = await openSheet();
    const real = window.setTimeout;
    const late = vi.spyOn(window, "setTimeout").mockImplementation(((fn: () => void, ms = 0) =>
      // Radix FocusScope's deferred hand-back.
      real(fn, String(fn).includes("AUTOFOCUS_ON_UNMOUNT") ? 50 : ms)) as typeof setTimeout);
    await userEvent.click(within(sheet).getByRole("button", { name: /^Blank .* diagram$/ }));
    await new Promise((r) => real(r, 200));
    late.mockRestore();
    const drawer = screen.getByRole("dialog", { name: "Library" });
    expect(within(drawer).getByRole("textbox", { name: "New diagram name" })).toHaveFocus();
  });

  it("goes to the templates from the sheet", async () => {
    render(<App />);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole("button", { name: "Manage templates…" }));
    expect(window.location.pathname).toBe("/templates");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New" })).toBeNull());
  });

  it("has a compact editor header with Share and a menu of the other actions", async () => {
    window.history.pushState(null, "", "/d/d1");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Login flow" })).toBeInTheDocument();
    const header = screen.getAllByRole("banner")[0] as HTMLElement;
    expect(within(header).getByRole("button", { name: "Share" })).toBeInTheDocument();
    expect(within(header).queryByRole("button", { name: "Account menu" })).not.toBeInTheDocument();
    expect(within(header).queryByRole("button", { name: /History/ })).not.toBeInTheDocument();
    await userEvent.click(within(header).getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: /History/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitemcheckbox", { name: /Default/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Edit themes/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: /Customize/ }));
    expect(await screen.findByRole("button", { name: "Close Customize" })).toBeInTheDocument();
  });
});
