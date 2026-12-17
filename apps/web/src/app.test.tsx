import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./app";

describe("App", () => {
  it("renders the placeholder page", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Diagrams" })).toBeInTheDocument();
  });
});
