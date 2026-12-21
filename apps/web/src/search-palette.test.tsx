import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";

vi.mock("./source-editor", async () => (await import("./test-source-editor")).mock);

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
const hit = {
  id: "d1",
  folderId: null,
  title: "Login flow",
  format: "plantuml",
  version: 1,
  themeId: null,
  createdAt: "",
  updatedAt: "",
};

function mock(results: unknown[]) {
  const fn = vi.fn((url: string) =>
    url.endsWith("/auth/me")
      ? json({ id: "u", username: "ada" })
      : url.includes("/search")
        ? json(results)
        : url.endsWith("/diagrams/d1")
          ? json({ ...hit, source: "@startuml\n@enduml" })
          : json([]),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("search palette", () => {
  it("opens with Ctrl+K, searches and selects a result", async () => {
    const fn = mock([hit]);
    render(<App />);
    await screen.findByRole("button", { name: "Account menu" });
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(await screen.findByPlaceholderText(/Search diagrams/), "login");
    await userEvent.click(await screen.findByText("Login flow"));
    expect(fn).toHaveBeenCalledWith("/api/search?q=login", expect.anything());
    expect(screen.queryByPlaceholderText(/Search diagrams/)).toBeNull();
    expect(await screen.findByLabelText("PlantUML source")).toBeInTheDocument();
  });

  it("shows an empty state when nothing matches", async () => {
    mock([]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Search/ }));
    await userEvent.type(screen.getByPlaceholderText(/Search diagrams/), "zzz");
    expect(await screen.findByText("No diagrams found.")).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    mock([]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Search/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(/Search diagrams/)).toBeNull();
  });
});
