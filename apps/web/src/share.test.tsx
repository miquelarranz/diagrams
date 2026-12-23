import { buildMermaidPreamble } from "@diagrams/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./app";
import { ShareDialog } from "./share-dialog";
import { MOBILE_QUERY } from "./use-mobile";

const json = (status: number, body?: unknown) =>
  Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));

const drawMermaid = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<string>>());
vi.mock("./mermaid-renderer", () => ({ renderMermaid: drawMermaid }));

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("public share page", () => {
  it("shows the diagram as an image without asking to sign in", async () => {
    window.history.pushState({}, "", "/s/tok123");
    const fetchMock = vi.fn(() => json(200, { format: "plantuml", title: "Flow" }));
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
      vi.fn(() => json(200, { format: "plantuml", title: "Flow" })),
    );
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Flow" })).toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });
});

describe("public share page with a Mermaid diagram", () => {
  const shared = {
    format: "mermaid",
    title: "Sea",
    source: "flowchart TD\n  A --> B",
    theme: '%%{init: {"theme": "forest"}}%%',
    style: { background: "#FFEEDD" },
  };
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="200"><text>ä</text></svg>';

  const open = () => {
    drawMermaid.mockReset();
    window.history.pushState({}, "", "/s/tok");
    const fetchMock = vi.fn(() => json(200, shared));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("draws it here, with its theme and style, as an image that scales to the page", async () => {
    const fetchMock = open();
    drawMermaid.mockResolvedValue(svg);
    const { container } = render(<App />);
    const img = await screen.findByRole("img", { name: "Sea" });
    expect(img).toHaveAttribute(
      "src",
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    );
    expect(img).toHaveClass("max-w-full", "h-auto");
    // Never inline: in an image nothing runs, links nowhere or takes a click.
    expect(container.querySelector("text")).toBeNull();
    expect(drawMermaid).toHaveBeenCalledWith(
      shared.source,
      expect.any(AbortSignal),
      buildMermaidPreamble(shared.style, shared.theme),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Sea" })).toBeInTheDocument();
    expect(screen.getByText("Shared · read-only")).toBeInTheDocument();
  });

  it("says so when the source cannot be drawn", async () => {
    open();
    drawMermaid.mockRejectedValue(new Error("Parse error"));
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not draw the diagram");
    expect(screen.getByRole("heading", { name: "Sea" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Sea" })).toBeNull();
  });
});

describe("ShareDialog", () => {
  const link = { token: "tok1", diagramId: "d1", createdAt: "2026-01-01" };

  it.each([
    ["mermaid", "Mermaid"],
    ["plantuml", "PlantUML"],
  ] as const)("shows that the diagram is %s", async (format, label) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(200, [])),
    );
    render(<ShareDialog diagramId="d1" format={format} onClose={() => {}} />);
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it("creates, copies and revokes a link", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(201, link);
      if (init?.method === "DELETE") return json(204);
      return json(200, []);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ShareDialog diagramId="d1" format="plantuml" onClose={() => {}} />);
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
    render(<ShareDialog diagramId="d1" format="plantuml" onClose={() => {}} />);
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
    render(<ShareDialog diagramId="d1" format="plantuml" onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Create link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not create");
  });
});

describe("ShareDialog on a phone", () => {
  const link = { token: "tok1", diagramId: "d1", createdAt: "2026-01-01" };
  const onClose = vi.fn();
  const sheet = () => screen.getByRole("dialog", { name: "Share" });

  const open = async (links: (typeof link)[] = [link]) => {
    onClose.mockClear();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === MOBILE_QUERY,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(201, link);
      if (init?.method === "DELETE") return json(204);
      return json(200, links);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ShareDialog diagramId="d1" format="plantuml" onClose={onClose} />);
    return fetchMock;
  };

  it("is a bottom sheet where links are created, copied and revoked", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const fetchMock = await open([]);
    expect(within(sheet()).getByRole("slider")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create link" }));
    await user.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/s/tok1`);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revoke" }));
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ method: "DELETE" }),
    );
    await user.click(await screen.findByRole("button", { name: "Revoke link" }));
    await waitFor(() => expect(screen.queryByLabelText("Link")).toBeNull());
    expect(sheet()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape, but Escape in the confirmation closes only that", async () => {
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on swipe down and with the close button", async () => {
    await open();
    const handle = within(sheet()).getByRole("slider");
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientY: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 700 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 700 });
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
