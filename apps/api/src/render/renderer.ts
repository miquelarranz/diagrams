import type { RenderOutput } from "@diagrams/shared";

export interface RenderResult {
  body: Uint8Array;
  contentType: string;
}

/** Turns diagram source into an image. One implementation per diagram format. */
export interface Renderer {
  render(source: string, output: RenderOutput, signal: AbortSignal): Promise<RenderResult>;
}

export type RenderErrorKind =
  | "invalid_source" // 422
  | "unsupported_format" // 422
  | "forbidden_include" // 422
  | "too_large" // 413
  | "timeout" // 504
  | "unavailable"; // 502

export class RenderError extends Error {
  constructor(
    readonly kind: RenderErrorKind,
    message: string,
    readonly line?: number,
  ) {
    super(message);
    this.name = "RenderError";
  }
}
