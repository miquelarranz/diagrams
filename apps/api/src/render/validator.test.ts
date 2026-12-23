import { describe, expect, it } from "vitest";
import { RenderService } from "./render-service";
import { RenderError, type Renderer } from "./renderer";
import { createRenderValidator } from "./validator";

const validator = (render: Renderer["render"]) =>
  createRenderValidator(
    new RenderService(
      { plantuml: { render } },
      { maxSourceBytes: 100, timeoutMs: 1000, cacheSize: 0 },
    ),
  );
const ok: Renderer["render"] = async () => ({
  body: new Uint8Array(),
  contentType: "image/svg+xml",
});

describe("createRenderValidator", () => {
  it("accepts source that renders", async () => {
    expect(await validator(ok)("plantuml", "@startuml\n@enduml")).toBeNull();
  });

  it("returns the renderer's message and line for invalid source", async () => {
    const check = validator(async () => {
      throw new RenderError("invalid_source", "Syntax Error?", 3);
    });
    expect(await check("plantuml", "x")).toBe("Syntax Error? (line 3)");
  });

  it("reports an unknown format, remote includes and oversized source", async () => {
    const check = validator(ok);
    expect(await check("graphviz", "x")).toMatch(/Supported: plantuml/);
    expect(await check("plantuml", "!include https://evil.test/x")).toMatch(/Remote !include/);
    expect(await check("plantuml", "x".repeat(101))).toMatch(/exceeds/);
  });

  it("lets Mermaid through: the browser draws it", async () => {
    expect(await validator(ok)("mermaid", "flowchart LR")).toBeNull();
  });

  it("lets source through when the renderer is down", async () => {
    const check = validator(async () => {
      throw new RenderError("unavailable", "down");
    });
    expect(await check("plantuml", "x")).toBeNull();
  });
});
