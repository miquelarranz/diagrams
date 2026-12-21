import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountMenu } from "./account-menu";
import { ToastHost } from "./ui";

afterEach(() => vi.unstubAllGlobals());

const setup = (local = false) => {
  const onSettings = vi.fn();
  const onSignOut = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastHost>
        <AccountMenu
          username="miquel"
          local={local}
          dark={false}
          onToggleDark={() => {}}
          onSettings={onSettings}
          onSignOut={onSignOut}
        />
      </ToastHost>
    </QueryClientProvider>,
  );
  return { onSettings, onSignOut };
};

const upload = (name = "d.zip") =>
  userEvent.upload(screen.getByLabelText("Zip file to import"), new File(["x"], name));

describe("AccountMenu", () => {
  it("shows the first two letters of the username, uppercase", () => {
    setup();
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("MI");
  });

  it("calls settings and sign out", async () => {
    const { onSettings, onSignOut } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it("links export to the zip download", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const link = await screen.findByRole("menuitem", { name: "Export all…" });
    expect(link).toHaveAttribute("href", "/api/export.zip");
    expect(link).toHaveAttribute("download", "diagrams.zip");
  });

  it("uploads the chosen file and toasts the result with the counts", async () => {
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
    setup();
    await upload();
    expect(
      await screen.findByText("Imported 2 diagrams, 1 already there, 3 ignored"),
    ).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/import");
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("omits zero counts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              foldersCreated: 0,
              diagramsCreated: 1,
              diagramsSkipped: 0,
              filesIgnored: 0,
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    setup();
    await upload();
    expect(await screen.findByText("Imported 1 diagram")).toBeInTheDocument();
  });

  it("toasts the API's message when the import is rejected", async () => {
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
    setup();
    await upload();
    expect(await screen.findByText("upload is too large")).toBeInTheDocument();
  });
});
