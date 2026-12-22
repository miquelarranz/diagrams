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

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);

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
      (url.endsWith("/themes") ? json(200, themes) : null) ??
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
    expect(screen.getByAltText("Rendered diagram")).toBeInTheDocument();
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
    expect(screen.getByAltText("Rendered diagram")).toBeInTheDocument();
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
});
