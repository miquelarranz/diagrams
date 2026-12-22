import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SearchPalette } from "./search-palette";
import { MOBILE_QUERY } from "./use-mobile";

function stubWidth(mobile: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: mobile && query === MOBILE_QUERY,
    addEventListener() {},
    removeEventListener() {},
  }));
}

/** The part of the screen above the on-screen keyboard. */
function stubVisualViewport(height: number, offsetTop = 0) {
  const viewport = Object.assign(new EventTarget(), { height, offsetTop });
  vi.stubGlobal("visualViewport", viewport);
  return viewport;
}

function open(onOpenChange = vi.fn()) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]")),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SearchPalette open onOpenChange={onOpenChange} onSelect={() => {}} />
    </QueryClientProvider>,
  );
  return onOpenChange;
}

const overlay = () => screen.getByTestId("search-overlay");

afterEach(() => vi.unstubAllGlobals());

describe("search palette on a phone", () => {
  it("has a close button, as there is no backdrop to tap", async () => {
    stubWidth(true);
    const onOpenChange = open();
    await userEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("fits above the keyboard and follows it", () => {
    stubWidth(true);
    const viewport = stubVisualViewport(844);
    open();
    expect(overlay().style.height).toBe("844px");
    act(() => {
      Object.assign(viewport, { height: 500, offsetTop: 40 });
      viewport.dispatchEvent(new Event("resize"));
    });
    expect(overlay().style.height).toBe("500px");
    expect(overlay().style.top).toBe("40px");
    act(() => {
      Object.assign(viewport, { offsetTop: 0 });
      viewport.dispatchEvent(new Event("scroll"));
    });
    expect(overlay().style.top).toBe("0px");
  });

  it("opens without a visual viewport", () => {
    stubWidth(true);
    vi.stubGlobal("visualViewport", null);
    open();
    expect(overlay().getAttribute("style")).toBeNull();
  });

  it("is left alone on a desktop", () => {
    stubWidth(false);
    stubVisualViewport(500);
    open();
    expect(overlay().getAttribute("style")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close search" })).not.toBeInTheDocument();
  });
});
