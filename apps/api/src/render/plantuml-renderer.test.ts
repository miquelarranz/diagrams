import { describe, expect, it, vi } from "vitest";
import { encodePlantUml, PlantUmlRenderer } from "./plantuml-renderer";
import { RenderError } from "./renderer";

const signal = () => new AbortController().signal;

describe("encodePlantUml", () => {
  it("matches the PlantUML reference encoding", () => {
    // Reference value from the PlantUML text-encoding docs.
    expect(encodePlantUml("Bob -> Alice : hello")).toBe("SyfFKj2rKt3CoKnELR1Io4ZDoSa70000");
  });
});

describe("PlantUmlRenderer", () => {
  it("returns the image for a valid diagram", async () => {
    const fetchFn = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response("<svg/>", { status: 200 }),
    );
    const r = new PlantUmlRenderer("http://pu:8080/", fetchFn as unknown as typeof fetch);
    const out = await r.render("@startuml\n@enduml", "svg", signal());
    expect(new TextDecoder().decode(out.body)).toBe("<svg/>");
    expect(out.contentType).toBe("image/svg+xml");
    expect(String(fetchFn.mock.calls[0]?.[0])).toMatch(/^http:\/\/pu:8080\/svg\/[\w-]+$/);
  });

  it("maps a 400 with error headers to invalid_source with the line", async () => {
    const fetchFn = async () =>
      new Response("<svg/>", {
        status: 400,
        headers: {
          "x-plantuml-diagram-error": "Syntax Error?",
          "x-plantuml-diagram-error-line": "3",
        },
      });
    const r = new PlantUmlRenderer("http://pu", fetchFn as unknown as typeof fetch);
    await expect(r.render("x", "svg", signal())).rejects.toMatchObject({
      kind: "invalid_source",
      message: "Syntax Error?",
      line: 3,
    });
  });

  it("maps an abort to timeout", async () => {
    const ac = new AbortController();
    const fetchFn = async () => {
      ac.abort();
      throw new Error("aborted");
    };
    const r = new PlantUmlRenderer("http://pu", fetchFn as unknown as typeof fetch);
    await expect(r.render("x", "svg", ac.signal)).rejects.toMatchObject({ kind: "timeout" });
  });

  it("maps a network failure or 5xx to unavailable", async () => {
    const down = new PlantUmlRenderer("http://pu", (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch);
    await expect(down.render("x", "svg", signal())).rejects.toBeInstanceOf(RenderError);
    const bad = new PlantUmlRenderer(
      "http://pu",
      (async () => new Response("", { status: 500 })) as unknown as typeof fetch,
    );
    await expect(bad.render("x", "svg", signal())).rejects.toMatchObject({ kind: "unavailable" });
  });
});
