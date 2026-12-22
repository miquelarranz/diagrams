// Loaded before React: jsdom lacks TransitionEvent, and without it React listens for the
// `webkit` prefixed transition events only.
globalThis.TransitionEvent ??= class extends Event {
  readonly propertyName: string;
  constructor(type: string, init: TransitionEventInit = {}) {
    super(type, init);
    this.propertyName = init.propertyName ?? "";
  }
} as unknown as typeof TransitionEvent;
