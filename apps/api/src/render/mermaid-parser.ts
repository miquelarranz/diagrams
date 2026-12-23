import { Worker } from "node:worker_threads";
import { MAX_MERMAID_EDGES, MAX_MERMAID_SOURCE } from "@diagrams/shared";

/** Long enough for the first call, which loads Mermaid. */
const TIMEOUT_MS = 10_000;
const MAX_HEAP_MB = 128;

export interface MermaidCheckerOptions {
  timeoutMs?: number;
  /** For tests. */
  workerUrl?: URL;
}

/**
 * Checks Mermaid source with Mermaid's own parser, returning its message or null. Parsing is
 * synchronous, so it runs in a worker thread that can be stopped, one source at a time. When the
 * worker fails or is too slow the source is let through, as when the PlantUML renderer is down.
 */
export function createMermaidChecker(options: MermaidCheckerOptions = {}) {
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  const workerUrl = options.workerUrl ?? new URL("./mermaid-parser-worker.mjs", import.meta.url);
  let worker: Worker | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  function start(): Worker {
    const started = new Worker(workerUrl, {
      workerData: { maxTextSize: MAX_MERMAID_SOURCE, maxEdges: MAX_MERMAID_EDGES },
      resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB },
    });
    const drop = () => {
      if (worker === started) worker = null;
    };
    started.on("error", (err) => {
      console.error("Mermaid parser failed", err);
      drop();
    });
    started.on("exit", drop);
    return started;
  }

  function parse(source: string): Promise<string | null> {
    worker ??= start();
    const current = worker;
    return new Promise((resolve) => {
      const done = (problem: string | null) => {
        clearTimeout(timer);
        current.off("message", done).off("error", failed).off("exit", failed);
        current.unref(); // an idle parser does not keep the process alive
        resolve(problem);
      };
      const failed = () => done(null);
      const timer = setTimeout(() => {
        worker = null;
        void current.terminate();
        done(null);
      }, timeoutMs);
      current.ref();
      current.on("message", done).on("error", failed).on("exit", failed);
      current.postMessage(source);
    });
  }

  return (source: string): Promise<string | null> => {
    if (source.length > MAX_MERMAID_SOURCE) {
      return Promise.resolve(`Diagram too large: more than ${MAX_MERMAID_SOURCE} characters`);
    }
    const result = queue.then(() => parse(source));
    queue = result.catch(() => {});
    return result.catch((err) => {
      console.error("Mermaid parser could not run", err);
      return null;
    });
  };
}

/** The process's one parser. */
export const checkMermaid = createMermaidChecker();
