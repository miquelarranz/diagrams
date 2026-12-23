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
    await userEvent.click(await screen.findByText("Login", { selector: "mark" }));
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

  it("shows the folder path, highlights the match and counts results", async () => {
    const fn = vi.fn((url: string) =>
      url.endsWith("/auth/me")
        ? json({ id: "u", username: "ada" })
        : url.includes("/search")
          ? json([{ ...hit, folderId: "f2" }])
          : url.endsWith("/folders")
            ? json([
                { id: "f1", name: "Product", parentId: null },
                { id: "f2", name: "Checkout", parentId: "f1" },
              ])
            : json([]),
    );
    vi.stubGlobal("fetch", fn);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Search/ }));
    expect(screen.getByText("Type to search.")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText(/Search diagrams/), "log");
    expect(await screen.findByText("Product / Checkout")).toBeInTheDocument();
    expect(screen.getByText("Log", { selector: "mark" })).toBeInTheDocument();
    expect(screen.getByText("1 result")).toBeInTheDocument();
  });

  it("opens the highlighted result with Enter", async () => {
    mock([hit]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Search/ }));
    await userEvent.type(screen.getByPlaceholderText(/Search diagrams/), "login");
    await screen.findByText("Login", { selector: "mark" });
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByLabelText("PlantUML source")).toBeInTheDocument();
  });

  it("shows each result's format once there is a Mermaid diagram", async () => {
    const flow = { ...hit, id: "d2", title: "Login pipeline", format: "mermaid" };
    const fn = vi.fn((url: string) =>
      url.endsWith("/auth/me")
        ? json({ id: "u", username: "ada" })
        : url.includes("/search") || url.endsWith("/diagrams")
          ? json([hit, flow])
          : json([]),
    );
    vi.stubGlobal("fetch", fn);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Search" }));
    await userEvent.type(screen.getByPlaceholderText(/Search diagrams/), "login");
    const results = await screen.findAllByRole("option");
    expect(results[0]).toHaveTextContent("PlantUML");
    expect(results[1]).toHaveTextContent("Mermaid");
  });

  it("closes on Escape", async () => {
    mock([]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Search/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(/Search diagrams/)).toBeNull();
  });
});
