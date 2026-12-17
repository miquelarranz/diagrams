import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportMenu } from "./export-menu";

let fetchFn: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchFn = vi.fn(() => Promise.resolve(new Response("data", { status: 200 })));
  vi.stubGlobal("fetch", fetchFn);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

const bodies = () => fetchFn.mock.calls.map(([, i]) => JSON.parse(i.body));

describe("ExportMenu", () => {
  it("downloads SVG and PNG with the right output", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ExportMenu source="a -> b" title="Login flow" />);
    fireEvent.click(screen.getByText("Export"));
    fireEvent.click(screen.getByText("Download PNG"));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("Export"));
    fireEvent.click(screen.getByText("Download SVG"));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(2));
    expect(bodies().map((b) => b.output)).toEqual(["png", "svg"]);
    click.mockRestore();
  });

  it("copies a PNG to the clipboard", async () => {
    const write = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { write } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(public items: unknown) {}
      },
    );
    render(<ExportMenu source="a -> b" title="t" />);
    fireEvent.click(screen.getByText("Copy image"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Image copied"));
    expect(write).toHaveBeenCalledTimes(1);
    expect(bodies()[0].output).toBe("png");
  });

  it("shows a message when the clipboard refuses, and downloads still work", async () => {
    const write = vi.fn(() => Promise.reject(new DOMException("denied", "NotAllowedError")));
    vi.stubGlobal("navigator", { clipboard: { write } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(public items: unknown) {}
      },
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ExportMenu source="a -> b" title="t" />);
    fireEvent.click(screen.getByText("Copy image"));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("clipboard access refused"),
    );
    fireEvent.click(screen.getByText("Export"));
    fireEvent.click(screen.getByText("Download SVG"));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });

  it("reports an export failure", async () => {
    fetchFn.mockResolvedValue(
      new Response(JSON.stringify({ message: "Syntax error" }), { status: 422 }),
    );
    render(<ExportMenu source="oops" title="t" />);
    fireEvent.click(screen.getByText("Export"));
    fireEvent.click(screen.getByText("Download SVG"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Syntax error"));
  });
});
