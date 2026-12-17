import type { AccessToken } from "@diagrams/shared";
import { render, screen, waitFor } from "@testing-library/react";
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
    render(<SettingsPage onBack={() => {}} />);

    expect(await screen.findByText(/laptop/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Token name"), "claude");
    await userEvent.click(screen.getByRole("button", { name: "Create token" }));
    expect(await screen.findByText("dg_secret")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Revoke laptop" }));
    await waitFor(() => expect(screen.getByText(/laptop \(revoked\)/)).toBeInTheDocument());
  });

  it("shows an error when loading fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 500)),
    );
    render(<SettingsPage onBack={() => {}} />);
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
    render(<SettingsPage onBack={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Claude" }));
    expect(await screen.findByText("None connected.")).toBeInTheDocument();
  });
});
