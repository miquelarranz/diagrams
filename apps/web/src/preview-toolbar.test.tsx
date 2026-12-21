import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as exp from "./preview-export";
import { PreviewToolbar } from "./preview-toolbar";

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
});
