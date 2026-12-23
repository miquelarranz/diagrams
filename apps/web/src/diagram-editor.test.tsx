import { buildMermaidPreamble, buildPreamble, MAX_PREAMBLE_LENGTH } from "@diagrams/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DiagramEditor,
  EditorShellContext,
  RENDER_DELAY_MS,
  RETRY_DELAY_MS,
  SAVE_DELAY_MS,
} from "./diagram-editor";
import { emit } from "./live";
import * as previewExport from "./preview-export";

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);
const drawMermaid = vi.hoisted(() => vi.fn());
vi.mock("./mermaid-renderer", () => ({ renderMermaid: drawMermaid }));

const diagram = (version: number, source: string) => ({
  id: "d1",
  folderId: null,
  title: "Login flow",
  format: "plantuml",
  version,
  themeId: null,
  createdAt: "",
  updatedAt: "",
  source,
});
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

type Handler = (method: string, url: string, body: { source: string }) => Promise<Response> | null;
let themes: unknown[] = [];
function mockFetch(handler: Handler) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    return (
      (url.endsWith("/themes") && (init?.method ?? "GET") === "GET" ? json(200, themes) : null) ??
      handler(init?.method ?? "GET", url, body) ??
      (url.includes("/revisions") ? json(200, []) : json(404, { error: "not_found" }))
    );
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
const svg = () => Promise.resolve(new Response("<svg/>", { status: 200 }));

function mount(shell?: Partial<{ local: boolean; onEditThemes: () => void }>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <EditorShellContext.Provider
        value={{ headerSlot: null, local: false, onEditThemes: () => {}, ...shell }}
      >
        <DiagramEditor id="d1" />
      </EditorShellContext.Provider>
    </QueryClientProvider>,
  );
}
const flush = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Opens the header theme menu (Radix opens on Enter). */
const openThemes = async () => {
  fireEvent.keyDown(screen.getByRole("button", { name: /^Theme/ }), { key: "Enter" });
  await flush(0);
};
const pick = async (name: string | RegExp) => {
  await openThemes();
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name }));
};
const type = (text: string) =>
  fireEvent.change(screen.getByLabelText("PlantUML source"), { target: { value: text } });

beforeEach(() => {
  themes = [];
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DiagramEditor", () => {
  it("gives the source editor the diagram's format", async () => {
    mockFetch((m, url) => {
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, { ...diagram(1, "flowchart LR"), format: "mermaid" });
      return null;
    });
    mount();
    await flush(0);
    expect(screen.getByLabelText("Mermaid source")).toHaveValue("flowchart LR");
  });

  it("renders after a pause and saves automatically", async () => {
    const fn = mockFetch((m, url, body) => {
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      if (url.endsWith("/render")) return svg();
      if (m === "PUT") return json(200, diagram(2, body.source));
      return null;
    });
    mount();
    await flush(0);
    type("a -> b");
    await flush(RENDER_DELAY_MS);
    expect(fn.mock.calls.filter(([u]) => String(u).endsWith("/render")).length).toBe(2);
    expect(screen.getByRole("group", { name: "Rendered diagram" })).toBeInTheDocument();
    await flush(SAVE_DELAY_MS);
    const put = fn.mock.calls.find(([, i]) => i?.method === "PUT");
    expect(JSON.parse(put?.[1]?.body as string)).toEqual({ expectedVersion: 1, source: "a -> b" });
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(localStorage.getItem("diagrams:draft:d1")).toBeNull();
  });

  it("restores unsaved text after a refresh", async () => {
    localStorage.setItem("diagrams:draft:d1", "unsaved text");
    mockFetch((m, url, body) => {
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      if (url.endsWith("/render")) return svg();
      if (m === "PUT") return json(200, diagram(2, body.source));
      return null;
    });
    mount();
    await flush(0);
    expect(screen.getByLabelText("PlantUML source")).toHaveValue("unsaved text");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await flush(SAVE_DELAY_MS);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("shows a render error and keeps the last good preview", async () => {
    let bad = false;
    mockFetch((m, url) => {
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "ok"));
      if (url.endsWith("/render"))
        return bad ? json(422, { error: "invalid_source", message: "Syntax error line 2" }) : svg();
      return json(200, diagram(2, "x"));
    });
    mount();
    await flush(0);
    bad = true;
    type("oops");
    await flush(RENDER_DELAY_MS);
    expect(screen.getByRole("alert")).toHaveTextContent("Syntax error line 2");
    expect(screen.getByRole("group", { name: "Rendered diagram" })).toBeInTheDocument();
  });

  it("shows a banner on 409 and does not overwrite; keep mine saves over theirs", async () => {
    let conflicted = true;
    const fn = mockFetch((m, url, body) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, conflicted ? diagram(1, "a") : diagram(5, "theirs"));
      if (m === "PUT")
        return conflicted
          ? json(409, { error: "conflict", message: "stale version" })
          : json(200, diagram(6, body.source));
      return null;
    });
    mount();
    await flush(0);
    type("mine");
    await flush(SAVE_DELAY_MS);
    expect(screen.getByRole("alert")).toHaveTextContent("changed elsewhere");
    const puts = () => fn.mock.calls.filter(([, i]) => i?.method === "PUT").length;
    expect(puts()).toBe(1);
    await flush(RETRY_DELAY_MS * 2);
    expect(puts()).toBe(1);

    conflicted = false;
    await act(async () => fireEvent.click(screen.getByText("Keep mine")));
    await flush(0);
    const last = fn.mock.calls.filter(([, i]) => i?.method === "PUT").at(-1);
    expect(JSON.parse(last?.[1]?.body as string)).toEqual({ expectedVersion: 5, source: "mine" });
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("reloads the server version from the conflict banner", async () => {
    let conflicted = true;
    mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, conflicted ? diagram(1, "a") : diagram(5, "theirs"));
      if (m === "PUT") return json(409, { error: "conflict", message: "stale" });
      return null;
    });
    mount();
    await flush(0);
    type("mine");
    await flush(SAVE_DELAY_MS);
    conflicted = false;
    await act(async () => fireEvent.click(screen.getByText("Reload theirs")));
    await flush(0);
    expect(screen.getByLabelText("PlantUML source")).toHaveValue("theirs");
    expect(localStorage.getItem("diagrams:draft:d1")).toBeNull();
  });

  it("shows an error and retries when the save fails", async () => {
    let offline = true;
    const fn = mockFetch((m, url, body) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      if (m === "PUT")
        return offline
          ? Promise.reject(new TypeError("offline"))
          : json(200, diagram(2, body.source));
      return null;
    });
    mount();
    await flush(0);
    type("b");
    await flush(SAVE_DELAY_MS);
    expect(screen.getByText(/Save failed/)).toBeInTheDocument();
    expect(localStorage.getItem("diagrams:draft:d1")).toBe("b");
    offline = false;
    await flush(RETRY_DELAY_MS);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(fn.mock.calls.filter(([, i]) => i?.method === "PUT").length).toBe(2);
  });

  it("restores a past revision", async () => {
    const fn = mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(3, "now"));
      if (url.endsWith("/revisions"))
        return json(200, [{ version: 2, title: "Login flow", createdAt: "2026-01-01T00:00:00Z" }]);
      if (url.endsWith("/revisions/2/restore")) return json(200, diagram(4, "old"));
      return null;
    });
    mount();
    await flush(0);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "History" })));
    await flush(0);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore version 3" })).toBeNull();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Restore version 2" })),
    );
    await flush(0);
    expect(screen.getByLabelText("PlantUML source")).toHaveValue("old");
    const call = fn.mock.calls.find(([u]) => String(u).endsWith("/restore"));
    expect(JSON.parse(call?.[1]?.body as string)).toEqual({ expectedVersion: 3 });
  });

  it("sets the diagram's own theme: renders and saves with it, then clears it", async () => {
    themes = [{ id: "t1", name: "Night", format: "plantuml", preamble: "x", isDefault: false }];
    const fn = mockFetch((m, url, body) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      if (m === "PUT")
        return json(200, { ...diagram(2, "a"), themeId: (body as { themeId?: string }).themeId });
      return null;
    });
    mount();
    await flush(0);
    await pick("Night");
    await flush(SAVE_DELAY_MS);
    const calls = fn.mock.calls.map(([u, i]) => [u, (i as RequestInit | undefined)?.body]);
    const put = calls.find(([, b]) => typeof b === "string" && b.includes("expectedVersion"));
    expect(JSON.parse(put?.[1] as string)).toMatchObject({ themeId: "t1", source: "a" });
    expect(
      calls.some(
        ([, b]) => typeof b === "string" && b.includes('"themeId":"t1"') && b.includes('"output"'),
      ),
    ).toBe(true);

    await pick(/^Default/);
    await flush(SAVE_DELAY_MS);
    const puts = fn.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === "PUT");
    expect(JSON.parse(((puts[1]?.[1] ?? {}) as RequestInit).body as string).themeId).toBeNull();
  });

  it("previews with the diagram's own style, so it looks as it will when shared", async () => {
    const style = { background: "#101010" };
    const fn = mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, { ...diagram(1, "a"), style });
      return null;
    });
    mount();
    await flush(0);
    type("a -> b");
    await flush(RENDER_DELAY_MS);
    const renders = fn.mock.calls.filter(([u]) => String(u).endsWith("/render"));
    expect(renders.map(([, i]) => JSON.parse(i?.body as string).style)).toEqual([style, style]);
  });

  it("lists Default (with the user's default by name), built-ins, then own themes of the format", async () => {
    themes = [
      { id: "mine", name: "Mine", format: "plantuml", builtin: false, isDefault: true },
      { id: "blueprint", name: "Blueprint", format: "plantuml", builtin: true },
      { id: "other", name: "Other format", format: "mermaid", builtin: false },
    ];
    mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      return null;
    });
    mount();
    await flush(0);
    await openThemes();
    const items = screen.getAllByRole("menuitemcheckbox").map((i) => i.textContent);
    expect(items).toEqual(["DefaultMine", "Blueprint", "Mine"]);
    expect(screen.getByRole("menuitem", { name: "Edit themes…" })).toBeInTheDocument();
  });

  it("shows None when there is no default theme, and opens the themes section", async () => {
    const onEditThemes = vi.fn();
    mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      return null;
    });
    mount({ onEditThemes });
    await flush(0);
    await openThemes();
    expect(screen.getByRole("menuitemcheckbox", { name: /None/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit themes…" }));
    expect(onEditThemes).toHaveBeenCalled();
  });

  it("offers a Mermaid diagram only Mermaid themes, and no way to change its format", async () => {
    themes = [
      { id: "plain", name: "Plain", format: "plantuml", builtin: true, preamble: "" },
      { id: "m1", name: "Forest", format: "mermaid", builtin: false, preamble: "" },
    ];
    drawMermaid.mockResolvedValue("<svg/>");
    mockFetch((m, url) => {
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, { ...diagram(1, "flowchart LR"), format: "mermaid" });
      return null;
    });
    mount();
    await flush(0);
    await openThemes();
    expect(screen.getByRole("menuitemcheckbox", { name: "Forest" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Plain" })).toBeNull();
    expect(screen.queryByText("PlantUML")).toBeNull();
    expect(screen.queryByRole("combobox", { name: /format/i })).toBeNull();
    expect(screen.queryByRole("radio", { name: /PlantUML|Mermaid/ })).toBeNull();
  });

  it("tags the history header with the format once the user has a Mermaid diagram", async () => {
    drawMermaid.mockResolvedValue("<svg/>");
    mockFetch((m, url) => {
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, { ...diagram(1, "flowchart LR"), format: "mermaid" });
      if (url.endsWith("/diagrams") && m === "GET")
        return json(200, [{ ...diagram(1, ""), format: "mermaid" }]);
      return null;
    });
    mount();
    await flush(0);
    fireEvent.click(screen.getByRole("button", { name: /History/ }));
    await flush(0);
    const header = screen.getByRole("heading", { name: "History" }).closest("header");
    expect(header).toHaveTextContent("Mermaid");
  });

  it("hides Share in local mode", async () => {
    mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      return null;
    });
    mount({ local: true });
    await flush(0);
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    expect(screen.getByRole("button", { name: "History" })).toBeInTheDocument();
  });

  it("announces each save state in a live region", async () => {
    mockFetch((m, url) => {
      if (url.endsWith("/render")) return svg();
      if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, diagram(1, "a"));
      return null;
    });
    mount();
    await flush(0);
    const out = screen.getByRole("status");
    expect(out).toHaveAttribute("aria-live", "polite");
    expect(out).toHaveTextContent("Saved");
    type("b");
    expect(out).toHaveTextContent("Unsaved changes");
    expect(out).toHaveAttribute("data-status", "unsaved");
  });

  describe("live updates", () => {
    const agent = (version: number, source: string) => {
      let current = diagram(1, "a");
      const fn = mockFetch((m, url, body) => {
        if (url.endsWith("/render")) return svg();
        if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, current);
        if (m === "PUT") return json(200, diagram(current.version + 1, body.source));
        return null;
      });
      return {
        fn,
        push: () => {
          current = diagram(version, source);
        },
      };
    };
    const puts = (fn: ReturnType<typeof vi.fn>) =>
      fn.mock.calls.filter(([, i]) => i?.method === "PUT").length;

    it("shows an agent update in the editor and preview without reloading", async () => {
      const { fn, push } = agent(2, "from agent");
      mount();
      await flush(0);
      push();
      await act(async () => emit({ type: "diagram", action: "updated", id: "d1", version: 2 }));
      await flush(0);
      expect(screen.getByLabelText("PlantUML source")).toHaveValue("from agent");
      const renders = fn.mock.calls.filter(([u]) => String(u).endsWith("/render"));
      expect(JSON.parse(renders.at(-1)?.[1]?.body as string)).toMatchObject({
        source: "from agent",
      });
      expect(screen.getByText("Saved")).toBeInTheDocument();
    });

    it("shows the conflict banner and overwrites nothing when there are unsaved edits", async () => {
      const { fn, push } = agent(2, "from agent");
      mount();
      await flush(0);
      type("mine");
      push();
      await act(async () => emit({ type: "diagram", action: "updated", id: "d1", version: 2 }));
      await flush(0);
      expect(screen.getByRole("alert")).toHaveTextContent("changed elsewhere");
      expect(screen.getByLabelText("PlantUML source")).toHaveValue("mine");
      await flush(SAVE_DELAY_MS * 3);
      expect(puts(fn)).toBe(0);
    });

    it("ignores other diagrams, my own saves and the same version", async () => {
      const { fn } = agent(2, "x");
      mount();
      await flush(0);
      const gets = () => fn.mock.calls.filter(([, i]) => !i?.method).length;
      const before = gets();
      await act(async () => emit({ type: "diagram", action: "updated", id: "other", version: 9 }));
      await act(async () => emit({ type: "diagram", action: "updated", id: "d1", version: 1 }));
      await act(async () => emit({ type: "folder", action: "created", id: "f" }));
      await flush(0);
      expect(gets()).toBe(before);
    });

    it("says the diagram was deleted on disk, keeps the text and stops saving", async () => {
      const { fn } = agent(2, "x");
      mount();
      await flush(0);
      type("mine");
      await act(async () => emit({ type: "diagram", action: "deleted", id: "d1" }));
      expect(screen.getByRole("alert")).toHaveTextContent("deleted");
      expect(screen.getByLabelText("PlantUML source")).toHaveValue("mine");
      await flush(SAVE_DELAY_MS * 3);
      expect(puts(fn)).toBe(0);
    });

    it("catches up after a reconnect", async () => {
      const { push } = agent(3, "caught up");
      mount();
      await flush(0);
      push();
      await act(async () => emit("resync"));
      await flush(0);
      expect(screen.getByLabelText("PlantUML source")).toHaveValue("caught up");
    });
  });

  describe("Customize", () => {
    const theme = (id: string, name: string, preamble: string, isDefault = false) => ({
      id,
      name,
      format: "plantuml",
      preamble,
      builtin: false,
      isDefault,
    });
    type Body = { source: string; style?: unknown; themeId?: string | null };
    /** A diagram that keeps what is saved to it; `state` changes how the server answers. */
    const server = (start: Record<string, unknown> = {}) => {
      const state = { conflict: false, renderFails: false };
      let current: Record<string, unknown> = { ...diagram(1, "a"), style: {}, ...start };
      const fn = mockFetch((m, url, body) => {
        if (url.endsWith("/render"))
          return state.renderFails
            ? json(422, { error: "invalid_source", message: "Syntax error line 2" })
            : svg();
        if (url.endsWith("/diagrams/d1") && m === "GET") return json(200, current);
        if (m === "PUT") {
          if (state.conflict) return json(409, { error: "conflict", message: "stale" });
          current = { ...current, ...(body as Body), version: Number(current.version) + 1 };
          return json(200, current);
        }
        return null;
      });
      const bodies = (match: (url: string, method?: string) => boolean) =>
        fn.mock.calls
          .filter(([u, i]) => match(String(u), i?.method))
          .map(([, i]) => JSON.parse(i?.body as string));
      return {
        state,
        change: (next: Record<string, unknown>) => {
          current = { ...current, ...next };
        },
        puts: () => bodies((_, m) => m === "PUT"),
        renders: () => bodies((u) => u.endsWith("/render")),
      };
    };
    const customize = () => screen.getByRole("button", { name: /^Customize/ });
    const open = async () => {
      fireEvent.click(customize());
      await flush(0);
    };
    const field = (name: string) => screen.getByRole("textbox", { name });
    const setColor = (name: string, value: string) =>
      fireEvent.change(field(name), { target: { value } });
    const reset = (name: string) => screen.queryByRole("button", { name: `Reset ${name}` });
    const row = (name: string) => field(name).closest("[data-setting-row]") as HTMLElement;
    const settle = async () => {
      await flush(RENDER_DELAY_MS);
      await flush(SAVE_DELAY_MS);
    };

    it("opens from the header button, which counts the changes", async () => {
      server({ style: { accent: "#0F766E", cornerRadius: 12 } });
      mount();
      await flush(0);
      expect(customize()).toHaveTextContent("2");
      expect(screen.queryByRole("textbox", { name: "Accent" })).toBeNull();
      await open();
      expect(customize()).toHaveAttribute("aria-pressed", "true");
      for (const name of ["Colors", "Typography", "Shape"])
        expect(screen.getByRole("heading", { name })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Component diagrams/ })).toBeInTheDocument();
      expect(screen.getByText("2 changes")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Close Customize" }));
      expect(screen.queryByRole("textbox", { name: "Accent" })).toBeNull();
    });

    it("shows one side panel at a time", async () => {
      server();
      mount();
      await flush(0);
      await open();
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "History" })));
      expect(screen.queryByRole("textbox", { name: "Accent" })).toBeNull();
      await open();
      expect(screen.getByRole("button", { name: "History" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });

    it("previews and saves a changed value without a Save step", async () => {
      const api = server();
      mount();
      await flush(0);
      await open();
      setColor("Accent", "#0f766e");
      expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
      await flush(RENDER_DELAY_MS);
      expect(api.renders().at(-1).style).toEqual({ accent: "#0F766E" });
      expect(api.puts()).toEqual([]);
      await flush(SAVE_DELAY_MS);
      expect(api.puts()).toEqual([
        { expectedVersion: 1, source: "a", style: { accent: "#0F766E" } },
      ]);
      expect(screen.getByText("Saved")).toBeInTheDocument();
      expect(customize()).toHaveTextContent("1");
      expect(reset("Accent")).toBeInTheDocument();
    });

    it("greys theme values with a Theme tag and resets a row to it", async () => {
      themes = [theme("t1", "Brand blue", "skinparam backgroundColor #F4F8FF", true)];
      const api = server({ style: { background: "#101010", accent: "#0F766E" } });
      mount();
      await flush(0);
      await open();
      expect(screen.getByText("Brand blue", { selector: "b" })).toBeInTheDocument();
      expect(field("Background")).toHaveValue("#101010");
      expect(row("Background")).not.toHaveTextContent("Theme");
      expect(row("Text")).toHaveTextContent("Default");
      fireEvent.click(reset("Background") as HTMLElement);
      expect(field("Background")).toHaveValue("");
      expect(field("Background")).toHaveAttribute("placeholder", "#F4F8FF");
      expect(row("Background")).toHaveTextContent("Theme");
      expect(reset("Background")).toBeNull();
      await settle();
      expect(api.puts().at(-1).style).toEqual({ accent: "#0F766E" });
    });

    it("steps a number from the theme's value", async () => {
      themes = [theme("t1", "Big", "skinparam defaultFontSize 18", true)];
      const api = server();
      mount();
      await flush(0);
      await open();
      fireEvent.click(screen.getByRole("button", { name: "Increase Size" }));
      await settle();
      expect(api.puts().at(-1).style).toEqual({ fontSize: 19 });
    });

    it("removes every change with Reset all, and the badge goes", async () => {
      const api = server({ style: { accent: "#0F766E", cornerRadius: 12 } });
      mount();
      await flush(0);
      await open();
      fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
      expect(customize()).toHaveTextContent(/^Customize$/);
      expect(screen.getByText("No changes")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reset all" })).toBeDisabled();
      await settle();
      expect(api.puts().at(-1).style).toEqual({});
      expect(api.renders().at(-1).style).toEqual({});
    });

    it("keeps changes across a theme switch and shows the new theme's values", async () => {
      themes = [
        theme("t1", "Day", "skinparam backgroundColor #EEEEEE", true),
        theme("t2", "Night", "skinparam backgroundColor #222222"),
      ];
      const api = server({ style: { accent: "#0F766E" } });
      mount();
      await flush(0);
      await open();
      expect(field("Background")).toHaveAttribute("placeholder", "#EEEEEE");
      await pick("Night");
      await settle();
      expect(screen.getByText("Night", { selector: "b" })).toBeInTheDocument();
      expect(field("Background")).toHaveAttribute("placeholder", "#222222");
      expect(field("Accent")).toHaveValue("#0F766E");
      expect(api.renders().at(-1)).toMatchObject({ themeId: "t2", style: { accent: "#0F766E" } });
    });

    it("tags plain defaults when there is no theme", async () => {
      server();
      mount();
      await flush(0);
      await open();
      expect(screen.getByText(/No theme/)).toBeInTheDocument();
      expect(field("Background")).toHaveAttribute("placeholder", "#FFFFFF");
      expect(row("Background")).toHaveTextContent("Default");
      expect(screen.queryByText("Theme", { selector: "[data-setting-row] *" })).toBeNull();
    });

    it("shows why the preview is blocked and applies no changes", async () => {
      const api = server({ style: { accent: "#0F766E" } });
      api.state.renderFails = true;
      mount();
      await flush(0);
      await open();
      const panel = screen
        .getByRole("heading", { name: "Customize" })
        .closest("section") as HTMLElement;
      expect(panel).toHaveTextContent("Syntax error line 2");
      expect(field("Accent")).toBeDisabled();
      expect(reset("Accent")).toBeDisabled();
      expect(screen.getByRole("button", { name: "Increase Size" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Reset all" })).toBeDisabled();
      api.state.renderFails = false;
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
      await flush(0);
      expect(field("Accent")).toBeEnabled();
    });

    it("offers Keep mine on a conflict and saves my style over theirs", async () => {
      const api = server();
      mount();
      await flush(0);
      await open();
      api.state.conflict = true;
      setColor("Accent", "#0F766E");
      await settle();
      expect(screen.getByRole("alert")).toHaveTextContent("changed elsewhere");
      api.state.conflict = false;
      api.change({ version: 5, style: { background: "#101010" } });
      await act(async () => fireEvent.click(screen.getByText("Keep mine")));
      await flush(0);
      expect(api.puts().at(-1)).toEqual({
        expectedVersion: 5,
        source: "a",
        style: { accent: "#0F766E" },
      });
    });

    it("reloads their style from the conflict banner", async () => {
      const api = server();
      mount();
      await flush(0);
      await open();
      api.state.conflict = true;
      setColor("Accent", "#0F766E");
      await settle();
      api.state.conflict = false;
      api.change({ version: 5, style: { accent: "#AA0000" } });
      await act(async () => fireEvent.click(screen.getByText("Reload theirs")));
      await flush(0);
      expect(field("Accent")).toHaveValue("#AA0000");
    });

    it("does not let an outside update overwrite an unsaved style change", async () => {
      const api = server();
      mount();
      await flush(0);
      await open();
      setColor("Accent", "#0F766E");
      api.change({ version: 2, style: {} });
      await act(async () => emit({ type: "diagram", action: "updated", id: "d1", version: 2 }));
      await flush(0);
      expect(screen.getByRole("alert")).toHaveTextContent("changed elsewhere");
      expect(field("Accent")).toHaveValue("#0F766E");
      await settle();
      expect(api.puts()).toEqual([]);
    });

    describe("Save as theme", () => {
      const saveAs = () => screen.getByRole("button", { name: "Save as theme…" });
      const dialog = () => screen.queryByRole("dialog", { name: "Save as theme" });
      const submit = async (name: string) => {
        fireEvent.change(screen.getByRole("textbox", { name: "Theme name" }), {
          target: { value: name },
        });
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save theme" })));
        await flush(0);
      };
      /** `server` plus a themes endpoint that records and keeps what is created. */
      const themeServer = (start: Record<string, unknown> = {}) => {
        const api = server(start);
        const created: Record<string, unknown>[] = [];
        const inner = globalThis.fetch;
        const state = { fail: false };
        vi.stubGlobal(
          "fetch",
          vi.fn((url: string, init?: RequestInit) => {
            if (!url.endsWith("/themes") || init?.method !== "POST") return inner(url, init);
            if (state.fail) return json(422, { error: "invalid_request", message: "nope" });
            const body = JSON.parse(init.body as string);
            created.push(body);
            const made = { ...body, id: "new", builtin: false };
            themes = [...themes, made];
            return json(201, made);
          }),
        );
        return { ...api, created, themeState: state };
      };
      const openDialog = async () => {
        mount();
        await flush(0);
        await open();
        fireEvent.click(saveAs());
        await flush(0);
      };

      it("is disabled with no changes", async () => {
        themeServer();
        mount();
        await flush(0);
        await open();
        expect(saveAs()).toBeDisabled();
      });

      it("creates a theme from the theme's text plus the changes, uses it and clears them", async () => {
        themes = [theme("t1", "Day", "skinparam backgroundColor #EEEEEE", true)];
        const api = themeServer({ style: { accent: "#0F766E" } });
        await openDialog();
        await submit("  Teal day ");
        expect(api.created).toEqual([
          {
            name: "Teal day",
            format: "plantuml",
            preamble: buildPreamble({ accent: "#0F766E" }, "skinparam backgroundColor #EEEEEE"),
            isDefault: false,
          },
        ]);
        expect(dialog()).toBeNull();
        expect(api.puts()).toEqual([
          { expectedVersion: 1, source: "a", themeId: "new", style: {} },
        ]);
        expect(api.renders().at(-1)).toMatchObject({ themeId: "new", style: {} });
        expect(screen.getByText("No changes")).toBeInTheDocument();
        expect(screen.getByText("Teal day", { selector: "b" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^Theme/ })).toHaveTextContent("Teal day");
        expect(customize()).toHaveTextContent(/^Customize$/);
        expect(screen.getByText("Saved")).toBeInTheDocument();
        expect(saveAs()).toBeDisabled();
      });

      it("builds on the theme as it is on the server now", async () => {
        themes = [theme("t1", "Day", "skinparam backgroundColor #EEEEEE", true)];
        const api = themeServer({ style: { accent: "#0F766E" } });
        await openDialog();
        themes = [theme("t1", "Day", "skinparam backgroundColor #DDDDDD", true)];
        await submit("Mine");
        expect(api.created[0]?.preamble).toBe(
          buildPreamble({ accent: "#0F766E" }, "skinparam backgroundColor #DDDDDD"),
        );
      });

      it.each([
        ["   ", "Name is required"],
        ["x".repeat(101), "Name is too long (max 100 characters)"],
        [" day ", "A theme with this name already exists"],
      ])("refuses the name %j and creates nothing", async (name, message) => {
        themes = [theme("t1", "Day", "")];
        const api = themeServer({ style: { accent: "#0F766E" } });
        await openDialog();
        await submit(name);
        expect(screen.getByRole("alert")).toHaveTextContent(message);
        expect(dialog()).not.toBeNull();
        expect(api.created).toEqual([]);
        expect(api.puts()).toEqual([]);
      });

      it("refuses a theme that would be too long", async () => {
        themes = [theme("t1", "Day", "'".repeat(MAX_PREAMBLE_LENGTH), true)];
        const api = themeServer({ style: { accent: "#0F766E" } });
        await openDialog();
        await submit("Mine");
        expect(screen.getByRole("alert")).toHaveTextContent("too long");
        expect(api.created).toEqual([]);
      });

      it("keeps the changes when creating fails, and nothing changes on Cancel", async () => {
        const api = themeServer({ style: { accent: "#0F766E" } });
        api.themeState.fail = true;
        await openDialog();
        await submit("Mine");
        expect(screen.getByRole("alert")).toHaveTextContent("nope");
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
        expect(dialog()).toBeNull();
        expect(screen.getByText("1 change")).toBeInTheDocument();
        await settle();
        expect(api.puts()).toEqual([]);
      });

      it("is disabled while the preview is blocked", async () => {
        const api = themeServer({ style: { accent: "#0F766E" } });
        api.state.renderFails = true;
        mount();
        await flush(0);
        await open();
        expect(saveAs()).toBeDisabled();
      });
    });
  });
});

describe("DiagramEditor with a Mermaid diagram", () => {
  const mermaidSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" id="m1"><style>#m1 rect{fill:red}</style><g class="cluster"><rect data-testid="shape"/></g></svg>';
  const serve = (source: string) =>
    mockFetch((m, url, body) => {
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, { ...diagram(1, source), format: "mermaid" });
      if (m === "PUT") return json(200, { ...diagram(2, body.source), format: "mermaid" });
      return null;
    });
  const preview = () => screen.getByRole("group", { name: "Rendered diagram" });

  const edit = (text: string) =>
    fireEvent.change(screen.getByLabelText("Mermaid source"), { target: { value: text } });

  beforeEach(() => {
    drawMermaid.mockReset();
    drawMermaid.mockResolvedValue(mermaidSvg);
  });

  it("draws in the browser as you type, with the drawing's styles", async () => {
    const fn = serve("flowchart TD");
    mount();
    await flush(0);
    edit("flowchart TD\nA-->B");
    await flush(RENDER_DELAY_MS);
    expect(drawMermaid).toHaveBeenLastCalledWith(
      "flowchart TD\nA-->B",
      expect.any(AbortSignal),
      "",
    );
    expect(preview().querySelector("style")?.textContent).toContain("#m1 rect");
    expect(fn.mock.calls.some(([u]) => String(u).endsWith("/render"))).toBe(false);
    expect(screen.getByRole("button", { name: "SVG" })).toBeEnabled();
  });

  const tool = (name: string) => screen.getByRole("button", { name });

  it("exports the last good diagram while the source has an error", async () => {
    const save = vi.spyOn(previewExport, "saveBlob").mockImplementation(() => {});
    serve("flowchart TD");
    mount();
    await flush(0);
    drawMermaid.mockRejectedValue(new Error("Parse error on line 2"));
    edit("flowchart TD\nA--");
    await flush(RENDER_DELAY_MS);
    expect(screen.getByRole("alert")).toHaveTextContent("Parse error");
    expect(tool("Copy image")).toBeEnabled();
    expect(tool("PNG")).toBeEnabled();
    expect(screen.queryByText("Nothing to export")).not.toBeInTheDocument();
    fireEvent.click(tool("SVG"));
    const [[blob] = []] = save.mock.calls;
    expect((blob as Blob).size).toBe(mermaidSvg.length);
    expect(save.mock.calls[0]?.[1]).toBe("Login flow.svg");
  });

  it("says there is nothing to export when nothing was ever drawn", async () => {
    drawMermaid.mockRejectedValue(new Error("Parse error on line 1"));
    serve("flowchart");
    mount();
    await flush(0);
    expect(screen.getByText("Nothing to export")).toBeInTheDocument();
    for (const n of ["Copy image", "SVG", "PNG"]) expect(tool(n)).toBeDisabled();
  });

  const mmd = (id: string, preamble: string, isDefault = false) => ({
    id,
    name: id,
    format: "mermaid",
    builtin: false,
    preamble,
    isDefault,
  });
  const drawnPreambles = () => drawMermaid.mock.calls.map((c) => c[2]);

  it("draws with the user's default Mermaid theme, not the PlantUML one", async () => {
    themes = [
      { ...mmd("puml", "skinparam x", true), format: "plantuml" },
      mmd("mine", "%% mine", true),
    ];
    serve("flowchart TD");
    mount();
    await flush(0);
    expect(drawnPreambles()).toEqual(["%% mine"]);
  });

  it("draws with the diagram's own theme, and again with the one picked", async () => {
    themes = [mmd("a", "%% a", true), mmd("b", "%% b")];
    mockFetch((m, url) => {
      if (url.endsWith("/diagrams/d1") && m === "GET")
        return json(200, { ...diagram(1, "flowchart TD"), format: "mermaid", themeId: "b" });
      if (m === "PUT") return json(200, { ...diagram(2, "flowchart TD"), format: "mermaid" });
      return null;
    });
    mount();
    await flush(0);
    expect(drawnPreambles()).toEqual(["%% b"]);
    await openThemes();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Default/ }));
    await flush(0);
    expect(drawnPreambles().at(-1)).toBe("%% a");
  });

  const openCustomize = async () => {
    fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
    await flush(0);
  };
  const setColor = (label: string, value: string) =>
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

  it("draws a changed style over the theme and saves it with the diagram", async () => {
    themes = [mmd("mine", "%% mine", true)];
    const fn = serve("flowchart TD");
    mount();
    await flush(0);
    await openCustomize();
    setColor("Lines and arrows", "#0F766E");
    await flush(RENDER_DELAY_MS);
    expect(drawnPreambles().at(-1)).toBe(buildMermaidPreamble({ lineColor: "#0F766E" }, "%% mine"));
    await flush(SAVE_DELAY_MS);
    const put = fn.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({
      source: "flowchart TD",
      style: { lineColor: "#0F766E" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
    await flush(RENDER_DELAY_MS);
    expect(drawnPreambles().at(-1)).toBe("%% mine");
  });

  it("shows flowchart and sequence groups, and no component diagrams", async () => {
    serve("flowchart TD");
    mount();
    await flush(0);
    await openCustomize();
    expect(screen.getByRole("button", { name: /Flowcharts/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sequence diagrams/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Component diagrams/ })).not.toBeInTheDocument();
    setColor("Accent", "#0F766E");
    fireEvent.click(screen.getByRole("button", { name: /Flowcharts/ }));
    expect(screen.getByText("Node fill")).toBeInTheDocument();
    expect(screen.getAllByText("Accent", { selector: "span" }).length).toBeGreaterThan(1);
  });

  it("saves the style as a Mermaid theme that draws the same", async () => {
    themes = [mmd("mine", "%% mine", true)];
    const created: Record<string, unknown>[] = [];
    serve("flowchart TD");
    const inner = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (!url.endsWith("/themes") || init?.method !== "POST") return inner(url, init);
        const made = { ...JSON.parse(String(init.body)), id: "new", builtin: false };
        created.push(made);
        themes = [...themes, made];
        return json(201, made);
      }),
    );
    mount();
    await flush(0);
    await openCustomize();
    setColor("Accent", "#0F766E");
    await flush(RENDER_DELAY_MS);
    const before = drawnPreambles().at(-1);
    fireEvent.click(screen.getByRole("button", { name: "Save as theme…" }));
    await flush(0);
    fireEvent.change(screen.getByRole("textbox", { name: "Theme name" }), {
      target: { value: "Teal" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save theme" })));
    await flush(RENDER_DELAY_MS);
    expect(created).toMatchObject([{ name: "Teal", format: "mermaid", preamble: before }]);
    expect(drawnPreambles().at(-1)).toBe(before);
  });

  it("shows the parser's message and keeps the last good preview", async () => {
    serve("flowchart TD");
    mount();
    await flush(0);
    drawMermaid.mockRejectedValue(new Error("Parse error on line 2:"));
    edit("flowchart TD\nA--");
    await flush(RENDER_DELAY_MS);
    expect(screen.getByRole("alert")).toHaveTextContent("Parse error on line 2:");
    expect(preview().querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "SVG" })).toBeEnabled();
  });

  it("says there is nothing to render for an empty source", async () => {
    serve("");
    mount();
    await flush(0);
    expect(screen.getByText("Nothing to render yet.")).toBeInTheDocument();
    expect(drawMermaid).not.toHaveBeenCalled();
  });

  it("opens Customize on a click in a drawing whose elements cannot be styled one by one", async () => {
    serve("flowchart TD");
    mount();
    await flush(RENDER_DELAY_MS);
    expect(screen.getByText("Click an element to style it")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("shape"));
    await flush(0);
    expect(screen.getByRole("button", { name: "Close Customize" })).toBeInTheDocument();
  });
});
