import { deflateRawSync } from "node:zlib";
import type { RenderOutput } from "@diagrams/shared";
import { RenderError, type Renderer, type RenderResult } from "./renderer";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";

/** PlantUML's own text encoding: raw deflate, then base64 with a custom alphabet. */
export function encodePlantUml(source: string): string {
  const data = deflateRawSync(Buffer.from(source, "utf8"));
  let out = "";
  for (let i = 0; i < data.length; i += 3) {
    const b1 = data[i] ?? 0;
    const b2 = data[i + 1] ?? 0;
    const b3 = data[i + 2] ?? 0;
    out += ALPHABET[b1 >> 2];
    out += ALPHABET[((b1 & 0x3) << 4) | (b2 >> 4)];
    out += ALPHABET[((b2 & 0xf) << 2) | (b3 >> 6)];
    out += ALPHABET[b3 & 0x3f];
  }
  return out;
}

const CONTENT_TYPES: Record<RenderOutput, string> = { svg: "image/svg+xml", png: "image/png" };

export class PlantUmlRenderer implements Renderer {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async render(source: string, output: RenderOutput, signal: AbortSignal): Promise<RenderResult> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/${output}/${encodePlantUml(source)}`;
    let res: Response;
    try {
      res = await this.fetchFn(url, { signal });
    } catch (err) {
      if (signal.aborted) throw new RenderError("timeout", "Rendering timed out");
      throw new RenderError(
        "unavailable",
        `PlantUML server unreachable: ${(err as Error).message}`,
      );
    }

    // The server answers 400 with the error image and describes the problem in headers.
    const errorHeader = res.headers.get("x-plantuml-diagram-error");
    if (res.status === 400 || errorHeader) {
      const line = Number(res.headers.get("x-plantuml-diagram-error-line"));
      throw new RenderError(
        "invalid_source",
        errorHeader ?? "Invalid PlantUML source",
        Number.isInteger(line) && line > 0 ? line : undefined,
      );
    }
    if (!res.ok) {
      throw new RenderError("unavailable", `PlantUML server returned ${res.status}`);
    }
    try {
      return { body: new Uint8Array(await res.arrayBuffer()), contentType: CONTENT_TYPES[output] };
    } catch {
      if (signal.aborted) throw new RenderError("timeout", "Rendering timed out");
      throw new RenderError("unavailable", "PlantUML server response was interrupted");
    }
  }
}
