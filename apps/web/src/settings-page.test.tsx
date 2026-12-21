import type { AccessToken } from "@diagrams/shared";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "./settings-page";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

const token: AccessToken = {
  id: "t1",
  name: "laptop",
  createdAt: "2026-12-01T10:00:00Z",
  revokedAt: null,
  lastUsedAt: null,
};

describe("SettingsPage", () => {
  it("creates a token and shows its secret once, then lists and revokes", async () => {
    let tokens = [token];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/tokens" && init?.method === "POST") {
        return json({ ...token, id: "t2", name: "claude", token: "dg_secret" }, 201);
      }
      if (url === "/api/tokens/t1" && init?.method === "DELETE") {
        tokens = [{ ...token, revokedAt: "2026-12-02T10:00:00Z" }];
        return new Response(null, { status: 204 });
      }
      return json(url === "/api/tokens" ? tokens : []);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsPage />);

    expect(await screen.findByText(/laptop/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Token name"), "claude");
    await userEvent.click(screen.getByRole("button", { name: "Create token" }));
    expect(await screen.findByText("dg_secret")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Revoke laptop" }));
    await userEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    await waitFor(() =>
      expect(screen.getByText(/created 2026-12-01, revoked/)).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Revoke laptop" })).toBeNull();
  });

  it("shows an error when loading fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 500)),
    );
    render(<SettingsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("failed (500)");
  });

  it("disconnects a connector", async () => {
    let grants = [{ id: "g1", clientName: "Claude", issuedAt: "2026-12-01T10:00:00Z" }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/oauth/grants/g1" && init?.method === "DELETE") {
          grants = [];
          return new Response(null, { status: 204 });
        }
        return json(url === "/api/oauth/grants" ? grants : []);
      }),
    );
    render(<SettingsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Claude" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("None connected.")).toBeInTheDocument();
  });

  it("copies the new token", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        url === "/api/tokens" && init?.method === "POST"
          ? json({ ...token, token: "dg_secret" }, 201)
          : json([]),
      ),
    );
    render(<SettingsPage />);
    await userEvent.type(await screen.findByLabelText("Token name"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Create token" }));
    await userEvent.click(await screen.findByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("dg_secret");
  });

  it("appearance: stored choice is respected, System follows the OS live", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json([])),
    );
    let dark = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    }));
    localStorage.setItem("diagrams_theme", "dark");
    render(<SettingsPage />);
    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    await userEvent.click(screen.getByRole("radio", { name: "System" }));
    expect(localStorage.getItem("diagrams_theme")).toBeNull();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    dark = true;
    act(() => {
      for (const l of listeners) l();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    await userEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(localStorage.getItem("diagrams_theme")).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
