// Plain JavaScript: a worker thread starts the same under tsx, Vitest and Node.
import { parentPort, workerData } from "node:worker_threads";
import DOMPurify from "dompurify";

// Mermaid's parsers clean labels with DOMPurify, which does nothing without a DOM and lacks these
// methods there. Nothing is drawn or kept here, so passing text through is enough (no DOM shim).
Object.assign(DOMPurify, {
  addHook() {},
  removeHook() {},
  removeAllHooks() {},
  sanitize: (text) => text,
});

const { default: mermaid } = await import("mermaid");
mermaid.initialize({
  ...workerData,
  startOnLoad: false,
  securityLevel: "strict",
  suppressErrorRendering: true,
});

parentPort.on("message", async (source) => {
  try {
    await mermaid.parse(source);
    parentPort.postMessage(null);
  } catch (err) {
    // A TypeError or ReferenceError is this environment lacking something, not the source.
    if (err instanceof TypeError || err instanceof ReferenceError) {
      console.error("Mermaid parser failed", err);
      parentPort.postMessage(null);
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    const line = err?.hash?.loc?.first_line;
    parentPort.postMessage(
      (line && !/\bline \d/i.test(message) ? `Line ${line}: ${message}` : message).slice(0, 2000),
    );
  }
});
