import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";
import { ShareDialog } from "./share-dialog";

const json = (status: number, body?: unknown) =>
  Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("public share page", () => {
  it("shows the diagram as an image without asking to sign in", async () => {
    window.history.pushState({}, "", "/s/tok123");
    const fetchMock = vi.fn(() => json(200, { title: "Flow" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    const img = await screen.findByAltText("Flow");
    expect(img).toHaveAttribute("src", "/api/public/shares/tok123/image");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("says not found for a revoked or unknown token", async () => {
    window.history.pushState({}, "", "/s/gone");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(404, { error: "not_found", message: "not found" })),
    );
    render(<App />);
    expect(await screen.findByText("Not found")).toBeInTheDocument();
  });

  it("says it could not load the diagram on a network failure", async () => {
    window.history.pushState({}, "", "/s/tok");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("network"))),
    );
    render(<App />);
    expect(await screen.findByText("Could not load the diagram")).toBeInTheDocument();
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("shows only the title and the image", async () => {
    window.history.pushState({}, "", "/s/tok");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(200, { title: "Flow" })),
    );
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Flow" })).toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });
});

describe("ShareDialog", () => {
  const link = { token: "tok1", diagramId: "d1", createdAt: "2026-01-01" };

  it("creates, copies and revokes a link", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(201, link);
      if (init?.method === "DELETE") return json(204);
      return json(200, []);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ShareDialog diagramId="d1" onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Create link" }));
    await userEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/s/tok1`);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ method: "DELETE" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Revoke link" }));
    await waitFor(() => expect(screen.queryByLabelText("Link")).toBeNull());
  });

  it("keeps the link when the revoke confirmation is cancelled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(200, [link])),
    );
    render(<ShareDialog diagramId="d1" onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Link")).toBeInTheDocument();
  });

  it("shows an error when creating fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_u: string, init?: RequestInit) =>
        init?.method === "POST" ? json(500) : json(200, []),
      ),
    );
    render(<ShareDialog diagramId="d1" onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Create link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not create");
  });
});
