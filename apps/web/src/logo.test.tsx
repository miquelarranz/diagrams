import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo, LogoIcon, LogoMark } from "./logo";

describe("Logo", () => {
  it("draws the mark with three circles and two lines", () => {
    const { container } = render(<LogoMark />);
    expect(container.querySelector("svg")).toHaveAttribute("viewBox", "0 0 40 40");
    expect(container.querySelectorAll("circle")).toHaveLength(3);
    expect(container.querySelector("path")).toHaveAttribute("d", "M15 18.5l10-6M15 21.5l10 6");
  });

  it("puts the white mark on a Cobalt rounded square in the icon", () => {
    const { container } = render(<LogoIcon size={32} />);
    const box = container.firstElementChild as HTMLElement;
    expect(box).toHaveClass("bg-accent");
    expect(box.style.width).toBe("32px");
    expect(container.querySelectorAll("circle")).toHaveLength(3);
  });

  it("shows the wordmark next to the icon", () => {
    render(<Logo />);
    expect(screen.getByText("Diagrams")).toBeInTheDocument();
  });
});
