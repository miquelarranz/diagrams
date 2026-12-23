import { buildMermaidPreamble } from "@diagrams/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";
import { MOBILE_QUERY } from "./use-mobile";

const drawMermaid = vi.hoisted(() => vi.fn());
vi.mock("./mermaid-renderer", () => ({ renderMermaid: drawMermaid }));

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

const preamble = async () => {
  await userEvent.click(await screen.findByRole("radio", { name: "Code" }));
  return screen.findByLabelText("Theme preamble");
};
const visual = () => userEvent.click(screen.getByRole("radio", { name: "Visual" }));
const hex = (label: string) => screen.findByRole("textbox", { name: label });
const lastRender = (calls: Call[]) =>
  calls.filter((c) => c.url.endsWith("/render")).at(-1)?.body as {
    source: string;
    preamble: string;
  };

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
    expect(screen.getByRole("textbox", { name: "Background" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Shadows" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Increase Size" })).toBeDisabled();
    expect(screen.getByText("1 line of this theme is only shown in Code")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Code" }));
    expect(screen.getByText("!theme plain")).toBeInTheDocument();
    expect(screen.queryByLabelText("Theme preamble")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/themes"))?.body).toEqual({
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
      expect(
        calls.find((c) => c.method === "POST" && c.url.endsWith("/themes"))?.body,
      ).toMatchObject({ name: "New theme" }),
    );
    await waitFor(() => expect(window.location.pathname).toBe("/themes/copy"));
  });
});

describe("theme page Visual tab", () => {
  const custom = (text: string) => ({ themes: [{ ...own("a", "Brand blue"), preamble: text }] });
  const OLD = "' mine\nskinparam backgroundColor #F4F8FF\nskinparam ranksep 80";

  it("is the first tab and shows the values of an older theme without changing it", async () => {
    setup("/themes/a", custom(OLD));
    expect(await hex("Background")).toHaveValue("#F4F8FF");
    expect(screen.getByRole("radio", { name: "Visual" })).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(await preamble()).toHaveValue(OLD);
  });

  it("applies a picker to the sample and saves only on Save, keeping other lines", async () => {
    const calls = setup("/themes/a", custom(OLD));
    const input = await hex("Accent");
    await userEvent.type(input, "#2563eb");
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");
    await waitFor(() =>
      expect(lastRender(calls)?.preamble).toContain("skinparam rectangleBorderColor #2563EB"),
    );
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = calls.find((c) => c.method === "PATCH");
    const saved = (patch?.body as { preamble: string } | undefined)?.preamble ?? "";
    expect(saved.startsWith("' mine\nskinparam ranksep 80\n' visual style start\n")).toBe(true);
    expect(saved).toContain("skinparam backgroundColor #F4F8FF");
  });

  it("never loses text when switching between Visual and Code", async () => {
    setup("/themes/a", custom(OLD));
    const text = "skinparam foo bar\n\nsomething odd {\n";
    fireEvent.change(await preamble(), { target: { value: text } });
    await visual();
    expect(await preamble()).toHaveValue(text);
  });

  it("counts kept lines in the footer and opens Code from it", async () => {
    setup("/themes/a", custom(OLD));
    expect(await screen.findByText("2 lines you wrote in Code are kept as they are")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "View in Code" }));
    expect(screen.getByLabelText("Theme preamble")).toBeInTheDocument();
  });

  it("has no footer when nothing is kept", async () => {
    setup("/themes/a", custom("skinparam shadowing false"));
    await hex("Background");
    expect(screen.queryByRole("button", { name: "View in Code" })).not.toBeInTheDocument();
  });

  it("shows an error for an invalid color and does not apply it", async () => {
    setup("/themes/a", custom(OLD));
    const input = await hex("Background");
    await userEvent.clear(input);
    await userEvent.type(input, "blue");
    expect(screen.getByRole("alert")).toHaveTextContent("#RRGGBB");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });

  it("flags an unfinished color when the field is left", async () => {
    setup("/themes/a", custom(OLD));
    const input = await hex("Background");
    await userEvent.clear(input);
    await userEvent.type(input, "#12");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.tab();
    expect(screen.getByRole("alert")).toHaveTextContent("#RRGGBB");
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });

  it("changes size, corners and shadows, and resets a setting", async () => {
    setup("/themes/a", custom(""));
    await hex("Background");
    await userEvent.click(screen.getByRole("button", { name: "Increase Size" }));
    screen.getByRole("slider", { name: "Corners" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.click(screen.getByRole("switch", { name: "Shadows" }));
    const code = await preamble();
    expect(code).toHaveValue(
      [
        "' visual style start",
        "skinparam defaultFontSize 15",
        "skinparam roundCorner 6",
        "skinparam shadowing true",
        "' visual style end",
      ].join("\n"),
    );
    await visual();
    await userEvent.click(screen.getByRole("button", { name: "Reset Size" }));
    expect((await preamble()).textContent).not.toContain("defaultFontSize");
  });

  it("counts the settings each diagram type overrides", async () => {
    setup(
      "/themes/a",
      custom("skinparam componentBackgroundColor #FFFFFF\nskinparam componentBorderColor #000000"),
    );
    const component = await screen.findByRole("button", { name: /Component diagrams/ });
    expect(component).toHaveTextContent("2 set");
    expect(screen.getByRole("button", { name: /Flow diagrams/ })).toHaveTextContent(
      "uses the shared values",
    );
    await userEvent.click(screen.getByRole("button", { name: /Flow diagrams/ }));
    await userEvent.type(await hex("Activity fill"), "#ffffff");
    expect(screen.getByRole("button", { name: /Flow diagrams/ })).toHaveTextContent("1 set");
  });

  it("switches the sample between diagram types", async () => {
    const calls = setup("/themes/a", custom(""));
    await waitFor(() => expect(lastRender(calls)?.source).toContain("component "));
    await userEvent.click(screen.getByRole("radio", { name: "Sequence" }));
    await waitFor(() => expect(lastRender(calls)?.source).toContain("participant "));
    await userEvent.click(screen.getByRole("radio", { name: "Flow" }));
    await waitFor(() => expect(lastRender(calls)?.source).toContain("start\n"));
  });
});

describe("theme page on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === MOBILE_QUERY,
      addEventListener() {},
      removeEventListener() {},
    }));
  });
  const banner = () => screen.getAllByRole("banner")[0] as HTMLElement;

  it("has the name, save state and Save in the shell header and Delete in a menu", async () => {
    const calls = setup("/themes/a");
    await screen.findByRole("heading", { name: "Brand blue" });
    const header = within(banner());
    expect(header.getByRole("heading", { name: "Brand blue" })).toBeInTheDocument();
    expect(header.getByRole("status")).toHaveTextContent("Saved");
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    fireEvent.change(await preamble(), { target: { value: "skinparam shadowing true" } });
    expect(header.getByRole("status")).toHaveTextContent("Unsaved changes");
    await userEvent.click(header.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toMatchObject({
        preamble: "skinparam shadowing true",
      }),
    );
    await userEvent.click(header.getByRole("button", { name: "More actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(await screen.findByRole("button", { name: "Delete theme" })).toBeInTheDocument();
  });

  it("collapses the details to a row that opens", async () => {
    setup("/themes/a");
    await screen.findByRole("heading", { name: "Brand blue" });
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Brand blue");
    expect(screen.getByRole("switch", { name: "Default for new diagrams" })).toBeInTheDocument();
  });

  it("opens the details when the name is refused", async () => {
    setup("/themes/a");
    await screen.findByRole("heading", { name: "Brand blue" });
    const details = screen.getByRole("button", { name: "Details" });
    await userEvent.click(details);
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.click(details);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Name is required");
  });

  it("sizes the style controls for touch", async () => {
    setup("/themes/a");
    const field = await screen.findByRole("textbox", { name: "Background" });
    expect(field.closest("[data-touch]")).not.toBeNull();
  });

  it("switches the sample type", async () => {
    const calls = setup("/themes/a");
    await userEvent.click(await screen.findByRole("radio", { name: "Sequence" }));
    await waitFor(() => expect(lastRender(calls)?.source).toContain("participant "));
  });

  it("asks before leaving through the drawer with unsaved edits", async () => {
    setup("/themes/a");
    fireEvent.change(await preamble(), { target: { value: "changed" } });
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    await userEvent.click(await screen.findByRole("button", { name: /Themes/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Print" }));
    expect(await screen.findByText("Discard unsaved changes?")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/themes/a");
  });

  it("offers Duplicate in the header for a built-in", async () => {
    setup("/themes/plain");
    await screen.findByRole("heading", { name: "Plain" });
    expect(within(banner()).getByRole("button", { name: "Duplicate" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });
});

describe("Mermaid theme page", () => {
  const preambleText = '%%{init: {"theme":"base"}}%%';
  const mermaidTheme = { ...own("m", "Brand blue"), format: "mermaid", preamble: preambleText };
  beforeEach(() => {
    drawMermaid.mockReset();
    drawMermaid.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg"/>');
  });

  it("edits the directive and draws a Mermaid sample with it as you type", async () => {
    const calls = setup("/themes/m", { themes: [mermaidTheme] });
    await userEvent.click(await screen.findByRole("radio", { name: "Code" }));
    const code = screen.getByLabelText("Theme preamble");
    expect(screen.getByText(/only what is between the markers/)).toBeInTheDocument();
    expect(screen.getByText("Everything here becomes a Mermaid init block")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Format" })).toHaveTextContent("Mermaid");
    expect(screen.getByRole("combobox", { name: "Format" })).toBeDisabled();
    await waitFor(() =>
      expect(drawMermaid).toHaveBeenLastCalledWith(
        expect.stringMatching(/^flowchart/),
        expect.any(AbortSignal),
        preambleText,
      ),
    );
    await userEvent.clear(code);
    await userEvent.type(code, "%% new");
    await waitFor(() => expect(drawMermaid.mock.calls.at(-1)?.[2]).toBe("%% new"));
    await userEvent.click(screen.getByRole("radio", { name: "Sequence" }));
    await waitFor(() => expect(drawMermaid.mock.calls.at(-1)?.[0]).toMatch(/^sequenceDiagram/));
    await userEvent.click(screen.getByRole("radio", { name: "Flow" }));
    await waitFor(() => expect(drawMermaid.mock.calls.at(-1)?.[0]).toMatch(/^flowchart TD/));
    await userEvent.click(screen.getByRole("radio", { name: "Component" }));
    await waitFor(() => expect(drawMermaid.mock.calls.at(-1)?.[0]).toMatch(/^flowchart LR/));
    expect(calls.some((c) => c.url.endsWith("/render"))).toBe(false);
  });

  it("shows an invalid directive's error, keeps the sample and does not save it", async () => {
    const calls = setup("/themes/m", { themes: [mermaidTheme] });
    await userEvent.click(await screen.findByRole("radio", { name: "Code" }));
    const code = screen.getByLabelText("Theme preamble");
    expect(await screen.findByAltText("Theme sample")).toBeInTheDocument();
    drawMermaid.mockRejectedValue(new Error("Theme: the init directive is not valid JSON"));
    await userEvent.type(code, "oops");
    expect(await screen.findByText(/not valid JSON/)).toBeInTheDocument();
    expect(screen.getByAltText("Theme sample")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("edits the marked block in the Visual tab and keeps the text outside it", async () => {
    const calls = setup("/themes/m", { themes: [mermaidTheme] });
    const field = await screen.findByRole("textbox", { name: "Lines and arrows" });
    fireEvent.change(field, { target: { value: "#0F766E" } });
    const expected = buildMermaidPreamble({ lineColor: "#0F766E" }, preambleText);
    await waitFor(() => expect(drawMermaid.mock.calls.at(-1)?.[2]).toBe(expected));
    await userEvent.click(screen.getByRole("radio", { name: "Code" }));
    expect(screen.getByLabelText("Theme preamble")).toHaveValue(expected);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(calls.find((c) => c.method === "PATCH")?.body).toMatchObject({ preamble: expected });
  });

  it("creates a Mermaid theme from /themes/new?format=mermaid", async () => {
    const calls = setup("/themes/new?format=mermaid");
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({
      format: "mermaid",
      preamble: expect.stringContaining("%%{init"),
    });
  });
});
