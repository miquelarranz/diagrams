import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as exp from "./preview-export";
import { PreviewToolbar } from "./preview-toolbar";
import { ToastHost } from "./ui";

describe("PreviewToolbar", () => {
  it("is disabled with nothing rendered", () => {
    render(<PreviewToolbar title="T" svg={null} fit onFit={() => {}} />);
    for (const n of ["Fit", "SVG", "PNG"])
      expect(screen.getByRole("button", { name: n })).toBeDisabled();
  });

  it("downloads the svg named after the title", () => {
    const save = vi.spyOn(exp, "saveBlob").mockImplementation(() => {});
    const blob = new Blob(["<svg/>"]);
    render(<PreviewToolbar title="Orders" svg={blob} fit onFit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "SVG" }));
    expect(save).toHaveBeenCalledWith(blob, "Orders.svg");
  });

  it("downloads the png at twice the size", async () => {
    const save = vi.spyOn(exp, "saveBlob").mockImplementation(() => {});
    const png = new Blob(["png"]);
    const conv = vi.spyOn(exp, "svgToPng").mockResolvedValue(png);
    render(<PreviewToolbar title="Orders" svg={new Blob(["<svg/>"])} fit onFit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "PNG" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith(png, "Orders.png"));
    expect(conv.mock.calls[0]?.[1]).toBe(2);
  });

  it("reports a failed png export", async () => {
    vi.spyOn(exp, "svgToPng").mockRejectedValue(new Error("x"));
    render(<PreviewToolbar title="T" svg={new Blob(["<svg/>"])} fit onFit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "PNG" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not export PNG");
  });

  it("has no copy button unless asked", () => {
    render(<PreviewToolbar title="T" svg={new Blob(["<svg/>"])} fit onFit={() => {}} />);
    expect(screen.queryByRole("button", { name: "Copy image" })).not.toBeInTheDocument();
  });

  it("copies the image at twice the size and says so", async () => {
    const png = new Blob(["png"]);
    const conv = vi.spyOn(exp, "svgToPng").mockResolvedValue(png);
    const copy = vi.spyOn(exp, "copyImage").mockResolvedValue();
    render(
      <ToastHost>
        <PreviewToolbar title="T" svg={new Blob(["<svg/>"])} fit onFit={() => {}} copy />
      </ToastHost>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy image" }));
    expect((await screen.findAllByText("Image copied")).length).toBeGreaterThan(0);
    expect(await copy.mock.calls[0]?.[0]).toBe(png);
    expect(conv.mock.calls[0]?.[1]).toBe(2);
  });

  it("reports a failed copy", async () => {
    vi.spyOn(exp, "svgToPng").mockResolvedValue(new Blob(["png"]));
    vi.spyOn(exp, "copyImage").mockRejectedValue(new Error("denied"));
    render(<PreviewToolbar title="T" svg={new Blob(["<svg/>"])} fit onFit={() => {}} copy />);
    fireEvent.click(screen.getByRole("button", { name: "Copy image" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not copy image");
  });
});
