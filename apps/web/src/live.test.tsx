import { QueryClient } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onLiveChange, useLiveEvents } from "./live";

class FakeSource {
  static all: FakeSource[] = [];
  handlers: Record<string, ((e: { data: string }) => void)[]> = {};
  closed = false;
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, fn: (e: { data: string }) => void) {
    this.handlers[type] = [...(this.handlers[type] ?? []), fn];
  }
  close() {
    this.closed = true;
  }
  fire(type: string, data = "{}") {
    for (const fn of this.handlers[type] ?? []) fn({ data });
  }
}

afterEach(() => {
  FakeSource.all = [];
  vi.unstubAllGlobals();
});

function setup() {
  vi.stubGlobal("EventSource", FakeSource);
  const qc = new QueryClient();
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const seen: unknown[] = [];
  onLiveChange((c) => seen.push(c));
  const view = renderHook(() => useLiveEvents(qc));
  return { es: FakeSource.all[0] as FakeSource, invalidate, seen, view };
}

describe("useLiveEvents", () => {
  it("refreshes the tree and tells editors when something changes", () => {
    const { es, invalidate, seen } = setup();
    expect(es.url).toBe("/api/events");
    es.fire("ready");
    es.fire("change", JSON.stringify({ type: "diagram", action: "created", id: "d" }));
    expect(invalidate.mock.calls.map(([f]) => f?.queryKey)).toContainEqual(["diagrams"]);
    expect(invalidate.mock.calls.map(([f]) => f?.queryKey)).toContainEqual(["folders"]);
    expect(seen).toEqual([{ type: "diagram", action: "created", id: "d" }]);
  });

  it("resyncs on a reconnect but not on the first connect", () => {
    const { es, seen, invalidate } = setup();
    es.fire("ready");
    expect(seen).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
    es.fire("ready");
    expect(seen).toEqual(["resync"]);
    expect(invalidate).toHaveBeenCalled();
  });

  it("ignores a malformed event and closes on unmount", () => {
    const { es, seen, view } = setup();
    es.fire("change", "not json");
    expect(seen).toEqual([]);
    view.unmount();
    expect(es.closed).toBe(true);
  });
});
