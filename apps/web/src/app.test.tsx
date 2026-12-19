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
    expect(await screen.findByRole("heading", { name: "Diagrams" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^mailto:/),
    );
    expect(screen.getAllByRole("img").length).toBeGreaterThanOrEqual(3);
  });

  it("shows the login page without a session and signs in", async () => {
    const fetchMock = vi.fn((url: string) =>
      url.endsWith("/auth/me")
        ? json(401, { error: "unauthorized", message: "sign in required" })
        : url.endsWith("/auth/login")
          ? json(200, { id: "1", username: "ada", role: "member" })
          : json(200, []),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "pw");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(/Signed in as ada/)).toBeInTheDocument();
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
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "bad");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid username or password");
  });

  it("skips the login page when the API already has a user (AUTH_MODE=none)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me")
          ? json(200, { id: "1", username: "local", role: "member" })
          : json(200, []),
      ),
    );
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Signed in as local/)).toBeInTheDocument());
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("shows the invite tools to the owner only", async () => {
    const fetchMock = vi.fn((url: string) =>
      url.endsWith("/invites")
        ? json(200, [])
        : json(200, { id: "1", username: "root", role: "owner" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    expect(await screen.findByRole("button", { name: "Create invite link" })).toBeInTheDocument();
  });

  it("hides accounts, settings, sign out and invites in local mode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/health")
          ? json(200, { status: "ok", mode: "local" })
          : url.endsWith("/auth/me")
            ? json(200, { id: "local", username: "local", role: "owner" })
            : json(200, []),
      ),
    );
    render(<App />);
    await screen.findByText("Diagrams");
    await waitFor(() => expect(screen.queryByText(/Signed in as/)).toBeNull());
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create invite link" })).toBeNull();
  });

  it("hides the invite tools from a member", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(200, { id: "2", username: "bob", role: "member" })),
    );
    render(<App />);
    await screen.findByText(/Signed in as bob/);
    expect(screen.queryByRole("button", { name: "Create invite link" })).toBeNull();
  });
});

describe("invite page", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  const out = () => json(401, { error: "unauthorized", message: "sign in required" });

  it("creates the account from a valid invite", async () => {
    window.history.replaceState(null, "", "/invite/abc");
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith("/auth/me")) return out();
      if (url.endsWith("/auth/invites/abc")) return json(200, { valid: true });
      if (/\/(folders|diagrams|themes)$/.test(url)) return json(200, []);
      return json(201, { id: "3", username: "bob", role: "member" });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    await userEvent.type(await screen.findByLabelText("Username"), "bob");
    await userEvent.type(screen.getByLabelText("Password"), "long enough pw");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/Signed in as bob/)).toBeInTheDocument();
  });

  it("refuses an expired, used or revoked invite", async () => {
    window.history.replaceState(null, "", "/invite/dead");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me") ? out() : json(404, { error: "invite_invalid", message: "no" }),
      ),
    );
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired, used or revoked/);
    expect(screen.queryByLabelText("Password")).toBeNull();
  });
});
