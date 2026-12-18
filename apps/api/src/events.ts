export interface ChangeEvent {
  type: "diagram" | "folder";
  action: "created" | "updated" | "moved" | "deleted";
  id: string;
  /** Diagram version after the write, when there is one. */
  version?: number;
}

export interface EventBus {
  publish(userId: string, event: ChangeEvent): void;
  /** Returns the unsubscribe function. */
  subscribe(userId: string, listener: (event: ChangeEvent) => void): () => void;
}

/** In-process fan-out, keyed by user: a listener only ever sees its own user's events. */
export function createEventBus(): EventBus {
  const listeners = new Map<string, Set<(event: ChangeEvent) => void>>();
  return {
    publish(userId, event) {
      for (const fn of listeners.get(userId) ?? []) fn(event);
    },
    subscribe(userId, listener) {
      const set = listeners.get(userId) ?? new Set();
      set.add(listener);
      listeners.set(userId, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(userId);
      };
    },
  };
}
