import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("App", () => {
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
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "bad");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid username or password");
  });

  it("skips the login page when the API already has a user (AUTH_MODE=none)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/auth/me") ? json(200, { id: "1", username: "local" }) : json(200, []),
      ),
    );
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Signed in as local/)).toBeInTheDocument());
    expect(screen.queryByLabelText("Password")).toBeNull();
  });
});
