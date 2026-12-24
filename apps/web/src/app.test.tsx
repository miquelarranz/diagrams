import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("App", () => {
  it("shows the landing page to a logged-out visitor", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(401, { error: "unauthorized", message: "sign in required" })),
    );
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Request access" })) {
      expect(link).toHaveAttribute("href", expect.stringMatching(/^mailto:/));
    }
    expect(screen.getAllByRole("img")).toHaveLength(3);
  });

  it("shows the login page without a session and signs in", async () => {
    const fetchMock = vi.fn((url: string) =>
      url.endsWith("/auth/me")
        ? json(401, { error: "unauthorized", message: "sign in required" })
        : url.endsWith("/auth/login")
          ? json(200, { id: "1", username: "ada" })
          : json(200, []),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Sign in" }))[0] as HTMLElement,
    );
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "pw");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("button", { name: "Account menu" })).toHaveTextContent("AD");
  });

  it("shows the API's error message on a failed sign-in", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        json(401, { error: "invalid_credentials", message: "invalid username or password" }).then(
          (r) => (url.endsWith("/auth/me") ? r : r),
        ),
      ),
    );
    render(<App />);
    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Sign in" }))[0] as HTMLElement,
    );
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "bad");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid username or password");
  });

  it("shows the too-many-attempts message after repeated failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        json(429, { error: "rate_limited", message: "too many failed attempts, try again later" }),
      ),
    );
    render(<App />);
    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Sign in" }))[0] as HTMLElement,
    );
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "bad");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too many failed attempts");
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute(
      "href",
      expect.stringContaining("mailto:"),
    );
  });

  it("shows the landing page with its headline, images and capabilities", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(401, { error: "unauthorized", message: "x" })),
    );
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Write diagrams as text. See them drawn as you type.",
    );
    expect(screen.getByText("Organise, share and edit them with Claude.")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Request access" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(screen.getByText("Works with Claude over MCP")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Component, sequence and flow diagrams written as PlantUML or Mermaid, with a live preview",
      ),
    ).toBeInTheDocument();
  });

  it("skips the login page when the API already has a user (AUTH_MODE=none)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me") ? json(200, { id: "1", username: "local" }) : json(200, []),
      ),
    );
    render(<App />);
    expect(await screen.findByRole("button", { name: "Account menu" })).toHaveTextContent("LO");
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("has no old header links, and the menu offers settings and sign out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me") ? json(200, { id: "1", username: "ada" }) : json(200, []),
      ),
    );
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    expect(await screen.findByText("ada")).toBeInTheDocument();
    for (const name of ["Settings", "Sign out", "Import diagrams…", "Export all…"]) {
      expect(screen.getByRole("menuitem", { name })).toBeInTheDocument();
    }
    expect(screen.queryByText(/Signed in as/)).toBeNull();
    expect(screen.queryByText("Export zip")).toBeNull();
  });

  it("sign out from a diagram page returns to the landing page", async () => {
    window.history.replaceState(null, "", "/d/abc");
    let out = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.endsWith("/auth/logout") || init?.method === "POST") {
          out = true;
          return json(200, {});
        }
        return url.endsWith("/auth/me") && !out
          ? json(200, { id: "1", username: "ada" })
          : out
            ? json(401, { error: "unauthorized", message: "sign in required" })
            : json(200, []);
      }),
    );
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    expect((await screen.findAllByRole("link", { name: "Request access" })).length).toBeGreaterThan(
      0,
    );
    expect(window.location.pathname).toBe("/");
    window.history.replaceState(null, "", "/");
  });

  it("local mode: menu has only dark mode, import and export, and no username", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/health")
          ? json(200, { status: "ok", mode: "local" })
          : url.endsWith("/auth/me")
            ? json(200, { id: "local", username: "local" })
            : json(200, []),
      ),
    );
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Account menu" })).toBeEnabled());
    // wait for the health check to land before opening the menu
    await waitFor(async () => {
      await userEvent.keyboard("{Escape}");
      await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
      expect(screen.queryByRole("menuitem", { name: "Settings" })).toBeNull();
      expect(
        screen.getAllByRole("menuitem").length + screen.getAllByRole("menuitemcheckbox").length,
      ).toBe(3);
    });
    expect(screen.queryByText("local")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).toBeNull();
  });

  it("opens search with Ctrl+K", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me") ? json(200, { id: "1", username: "ada" }) : json(200, []),
      ),
    );
    render(<App />);
    await screen.findByRole("button", { name: "Account menu" });
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(await screen.findByPlaceholderText(/Search diagrams/)).toBeInTheDocument();
  });

  it("dark mode switch persists", async () => {
    localStorage.removeItem("diagrams_theme");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me") ? json(200, { id: "1", username: "ada" }) : json(200, []),
      ),
    );
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Dark mode" }));
    expect(localStorage.getItem("diagrams_theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    localStorage.removeItem("diagrams_theme");
    document.documentElement.classList.remove("dark");
  });
});

describe("old invite links", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("treats /invite/<token> like any unknown path", async () => {
    window.history.replaceState(null, "", "/invite/abc");
    const fetchMock = vi.fn(() =>
      json(401, { error: "unauthorized", message: "sign in required" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    expect(await screen.findByLabelText("Password")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create account" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("invites"),
      expect.anything(),
    );
  });
});

describe("path routing", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  const me = { id: "1", username: "ada", role: "member" };
  const diagram = {
    id: "d1",
    title: "Alpha",
    folderId: null,
    format: "plantuml",
    source: "@startuml\n@enduml",
    version: 1,
    themeId: null,
    createdAt: "",
    updatedAt: "",
  };

  function stub(diagramStatus = 200) {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.endsWith("/auth/me")) return json(200, me);
        if (/\/diagrams\/[^/]+$/.test(url))
          return diagramStatus === 200
            ? json(200, diagram)
            : json(404, { error: "not_found", message: "no" });
        if (url.endsWith("/diagrams")) return json(200, [diagram]);
        return json(200, []);
      }),
    );
  }

  it("opens the diagram in the URL on load", async () => {
    window.history.replaceState(null, "", "/d/d1");
    stub();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Alpha" })).toBeInTheDocument();
  });

  it("navigates to /d/<id> when a diagram is selected", async () => {
    stub();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Alpha" }));
    expect(window.location.pathname).toBe("/d/d1");
  });

  it("shows the empty state for a missing or foreign diagram", async () => {
    window.history.replaceState(null, "", "/d/nope");
    stub(404);
    render(<App />);
    expect(await screen.findByText(/No diagram open/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows sign-in for /d/<id> when signed out", async () => {
    window.history.replaceState(null, "", "/d/d1");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(401, { error: "unauthorized", message: "x" })),
    );
    render(<App />);
    expect(await screen.findByLabelText("Username")).toBeInTheDocument();
  });

  it("shows settings inside the shell, without Invites", async () => {
    window.history.replaceState(null, "", "/settings");
    stub();
    render(<App />);
    expect(await screen.findByRole("navigation", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Library" })).toBeInTheDocument();
    expect(screen.queryByText(/invite/i)).toBeNull();
  });
});
