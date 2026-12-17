import { describe, expect, it, vi } from "vitest";
import { RenderService } from "./render-service";
import { RenderError, type Renderer } from "./renderer";

function fakeRenderer(impl?: Renderer["render"]) {
  const render = vi.fn(
    impl ??
      (async () => ({ body: new TextEncoder().encode("<svg/>"), contentType: "image/svg+xml" })),
  );
  return { render } satisfies Renderer;
}

function service(
  renderer: Renderer,
  opts: Partial<ConstructorParameters<typeof RenderService>[1]> = {},
) {
  return new RenderService(
    { plantuml: renderer },
    { maxSourceBytes: 100, timeoutMs: 50, cacheSize: 10, ...opts },
  );
}

const req = { source: "@startuml\nA->B\n@enduml", format: "plantuml", output: "svg" as const };

describe("RenderService", () => {
  it("renders and serves an identical second request from cache", async () => {
    const r = fakeRenderer();
    const s = service(r);
    await s.render(req);
    await s.render(req);
    expect(r.render).toHaveBeenCalledTimes(1);
  });

  it("keys the cache by output and by preamble", async () => {
    const r = fakeRenderer();
    const s = service(r, { themes: { dark: "!theme cyborg" } });
    await s.render(req);
    await s.render({ ...req, output: "png" });
    await s.render({ ...req, themeId: "dark" });
    expect(r.render).toHaveBeenCalledTimes(3);
    expect(r.render.mock.calls[2]?.[0]).toContain("!theme cyborg");
  });

  it("does not cache failures", async () => {
    const r = fakeRenderer(async () => {
      throw new RenderError("invalid_source", "bad", 2);
    });
    const s = service(r);
    await expect(s.render(req)).rejects.toMatchObject({ kind: "invalid_source", line: 2 });
    await expect(s.render(req)).rejects.toMatchObject({ kind: "invalid_source" });
    expect(r.render).toHaveBeenCalledTimes(2);
  });

  it("rejects an unknown format", async () => {
    await expect(
      service(fakeRenderer()).render({ ...req, format: "mermaid" }),
    ).rejects.toMatchObject({
      kind: "unsupported_format",
      message: expect.stringContaining("mermaid"),
    });
  });

  it("rejects an unknown theme", async () => {
    await expect(service(fakeRenderer()).render({ ...req, themeId: "nope" })).rejects.toMatchObject(
      {
        kind: "invalid_source",
      },
    );
  });

  it("rejects source over the size limit before rendering", async () => {
    const r = fakeRenderer();
    await expect(service(r).render({ ...req, source: "x".repeat(101) })).rejects.toMatchObject({
      kind: "too_large",
    });
    expect(r.render).not.toHaveBeenCalled();
  });

  it("measures the limit in bytes, not characters", async () => {
    await expect(
      service(fakeRenderer()).render({ ...req, source: "é".repeat(60) }),
    ).rejects.toMatchObject({
      kind: "too_large",
    });
  });

  it.each([
    "!include https://evil.example/x.puml",
    "  !includeurl http://evil.example/x.puml",
    "!includesub HTTPS://evil.example/x.puml!A",
    "!theme foo from https://evil.example",
    "!import ftp://evil.example/x.zip",
  ])("rejects remote include: %s", async (line) => {
    const r = fakeRenderer();
    await expect(
      service(r).render({ ...req, source: `@startuml\n${line}\n@enduml` }),
    ).rejects.toMatchObject({
      kind: "forbidden_include",
      line: 2,
    });
    expect(r.render).not.toHaveBeenCalled();
  });

  it("allows a local include directive through (the server sandbox handles it)", async () => {
    const r = fakeRenderer();
    await service(r).render({ ...req, source: "@startuml\n!include foo.puml\n@enduml" });
    expect(r.render).toHaveBeenCalled();
  });

  it("times out instead of hanging", async () => {
    const r = fakeRenderer(
      (_s, _o, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () =>
            reject(new RenderError("timeout", "Rendering timed out")),
          );
        }),
    );
    await expect(service(r, { timeoutMs: 20 }).render(req)).rejects.toMatchObject({
      kind: "timeout",
    });
  });

  it("times out even when the renderer ignores the signal", async () => {
    const r = fakeRenderer(() => new Promise(() => {}));
    await expect(service(r, { timeoutMs: 20 }).render(req)).rejects.toMatchObject({
      kind: "timeout",
    });
  });
});
