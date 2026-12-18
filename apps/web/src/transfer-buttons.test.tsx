import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransferButtons } from "./transfer-buttons";

afterEach(() => vi.unstubAllGlobals());

const renderButtons = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TransferButtons />
    </QueryClientProvider>,
  );

describe("TransferButtons", () => {
  it("links export to the zip download", () => {
    renderButtons();
    expect(screen.getByRole("link", { name: "Export zip" })).toHaveAttribute(
      "href",
      "/api/export.zip",
    );
  });

  it("uploads the chosen file and reports what was imported", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            foldersCreated: 1,
            diagramsCreated: 2,
            diagramsSkipped: 1,
            filesIgnored: 3,
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderButtons();
    await userEvent.upload(
      screen.getByLabelText("Zip file to import"),
      new File(["x"], "d.zip", { type: "application/zip" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Imported 2 diagrams, 1 already there, 3 ignored",
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/import");
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("shows the API's message when the import is rejected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: "too_large", message: "upload is too large" }), {
            status: 413,
          }),
        ),
      ),
    );
    renderButtons();
    await userEvent.upload(screen.getByLabelText("Zip file to import"), new File(["x"], "d.zip"));
    expect(await screen.findByRole("alert")).toHaveTextContent("upload is too large");
  });
});
