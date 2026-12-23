// Loaded before React: jsdom lacks TransitionEvent, and without it React listens for the
// `webkit` prefixed transition events only.
globalThis.TransitionEvent ??= class extends Event {
  readonly propertyName: string;
  constructor(type: string, init: TransitionEventInit = {}) {
    super(type, init);
    this.propertyName = init.propertyName ?? "";
  }
} as unknown as typeof TransitionEvent;

// jsdom's Blob cannot be read back as text.
if (typeof Blob !== "undefined" && !Blob.prototype.text) {
  Blob.prototype.text = function (this: Blob) {
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(this);
    });
  };
}
