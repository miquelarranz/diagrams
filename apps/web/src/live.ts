import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

export interface LiveChange {
  type: "diagram" | "folder";
  action: "created" | "updated" | "moved" | "deleted";
  id: string;
  version?: number;
}

type Listener = (change: LiveChange | "resync") => void;
const listeners = new Set<Listener>();

/** Open editors hear about diagram changes here. `"resync"` means events may have been missed. */
export function onLiveChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Hands a change to the open editors. Exported for the tests. */
export const emit = (c: LiveChange | "resync") => {
  for (const fn of listeners) fn(c);
};

/**
 * Subscribes to `GET /events` while mounted. Every change refreshes the tree queries.
 * EventSource reconnects by itself; each reconnect resyncs, so nothing is lost.
 */
export function useLiveEvents(qc: QueryClient, url = "/api/events") {
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const refresh = () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["folders"] }),
        qc.invalidateQueries({ queryKey: ["diagrams"] }),
        qc.invalidateQueries({ queryKey: ["search"] }),
      ]);
    let opened = false;
    const es = new EventSource(url);
    es.addEventListener("ready", () => {
      // A second "ready" is a reconnect: catch up on whatever happened in between.
      if (opened) {
        void refresh();
        emit("resync");
      }
      opened = true;
    });
    es.addEventListener("change", (e) => {
      let change: LiveChange;
      try {
        change = JSON.parse((e as MessageEvent<string>).data) as LiveChange;
      } catch {
        return;
      }
      void refresh();
      emit(change);
    });
    return () => es.close();
  }, [qc, url]);
}
