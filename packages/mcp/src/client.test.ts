import { describe, expect, it } from "vitest";
import { DiagramsApiError, DiagramsClient } from "./client";

const reply = (status: number, body: unknown) =>
  (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })) as unknown as typeof fetch;
const client = (fetch: typeof globalThis.fetch) =>
  new DiagramsClient({ baseUrl: "http://api.test/", token: "dg_x", fetch });

describe("DiagramsClient errors", () => {
  it.each([
    [401, {}, /rejected the token/],
    [403, {}, /cannot do it/],
    [404, { message: "diagram not found" }, /Not found: diagram not found/],
    [
      409,
      { message: "diagram is at version 3" },
      /Version conflict: diagram is at version 3.*get_diagram/,
    ],
    [500, { message: "boom" }, /returned 500: boom/],
  ])("maps %s to a readable message", async (status, body, message) => {
    await expect(client(reply(status, body)).getDiagram("a")).rejects.toThrow(message);
  });

  it("says when the API cannot be reached", async () => {
    const down = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    await expect(client(down).me()).rejects.toThrow(DiagramsApiError);
    await expect(client(down).me()).rejects.toThrow(/Cannot reach/);
  });

  it("lists templates from /templates", async () => {
    let url = "";
    const spy = (async (u: string) => {
      url = u;
      return new Response(
        JSON.stringify([
          { id: "a", name: "n", builtin: true, format: "plantuml", title: "t", source: "s" },
        ]),
        { headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;
    const out = await client(spy).listTemplates();
    expect(url).toContain("/templates");
    expect(out[0]?.builtin).toBe(true);
  });

  it("sends the token as a bearer header", async () => {
    let seen = "";
    const spy = (async (_u: string, init?: RequestInit) => {
      seen = new Headers(init?.headers).get("authorization") ?? "";
      return new Response("[]", { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    await client(spy).listThemes();
    expect(seen).toBe("Bearer dg_x");
  });
});
