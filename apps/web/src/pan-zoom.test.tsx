import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FITTED, moveView, PanZoom } from "./pan-zoom";

describe("moveView", () => {
  it("pans with one finger", () => {
    const next = moveView(FITTED, { x: 0, y: 0, spread: 0 }, { x: 30, y: -10, spread: 0 }, 1);
    expect(next).toEqual({ zoom: 1, x: 30, y: -10 });
  });

  it("zooms about the point between two fingers", () => {
    const next = moveView(FITTED, { x: 50, y: 0, spread: 100 }, { x: 50, y: 0, spread: 200 }, 1);
    // The point under the fingers (50 right of centre) stays there.
    expect(next).toEqual({ zoom: 2, x: -50, y: 0 });
  });

  it("keeps the zoom within bounds, and allows more for a diagram fitted very small", () => {
    const pinch = (spread: number, base: number) =>
      moveView(FITTED, { x: 0, y: 0, spread: 10 }, { x: 0, y: 0, spread }, base).zoom;
    expect(pinch(1, 1)).toBe(0.5);
    expect(pinch(10_000, 1)).toBe(8);
    expect(pinch(10_000, 0.1)).toBe(30);
  });
});

describe("PanZoom", () => {
  const onClick = vi.fn();
  const onGesture = vi.fn();
  function mount(fitRequest = 0) {
    return (
      <PanZoom fitRequest={fitRequest} onGesture={onGesture}>
        <button type="button" onClick={onClick}>
          node
        </button>
      </PanZoom>
    );
  }
  const node = () => screen.getByRole("button", { name: "node" });
  const transform = () => screen.getByTestId("pan-zoom-content").style.transform;
  const down = (id: number, x: number, y: number) =>
    fireEvent.pointerDown(node(), { pointerId: id, clientX: x, clientY: y, button: 0 });
  const move = (id: number, x: number, y: number) =>
    fireEvent.pointerMove(node(), { pointerId: id, clientX: x, clientY: y });
  const up = (id: number) => fireEvent.pointerUp(node(), { pointerId: id });

  it("lets a tap through to the diagram", () => {
    onClick.mockClear();
    onGesture.mockClear();
    render(mount());
    down(1, 0, 0);
    move(1, 2, 2);
    up(1);
    fireEvent.click(node());
    expect(onClick).toHaveBeenCalledOnce();
    expect(onGesture).not.toHaveBeenCalled();
    expect(transform()).toBe("translate(0px, 0px) scale(1)");
  });

  it("pans on a drag, swallows its click, and Fit restores the view", () => {
    onClick.mockClear();
    onGesture.mockClear();
    const view = render(mount());
    down(1, 0, 0);
    move(1, 40, 20);
    up(1);
    fireEvent.click(node());
    expect(onClick).not.toHaveBeenCalled();
    expect(onGesture).toHaveBeenCalled();
    expect(transform()).toBe("translate(40px, 20px) scale(1)");
    view.rerender(mount(1));
    expect(transform()).toBe("translate(0px, 0px) scale(1)");
  });

  it("zooms on a pinch", () => {
    render(mount());
    down(1, -50, 0);
    down(2, 50, 0);
    move(2, 150, 0);
    up(1);
    up(2);
    expect(transform()).toContain("scale(2)");
  });
});
