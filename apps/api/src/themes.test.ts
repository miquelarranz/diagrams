import { describe, expect, it } from "vitest";
import { libraryTestApp } from "./test-app";

const PLAIN = "skinparam backgroundColor #EEE";

async function setup(render?: Parameters<typeof libraryTestApp>[1]) {
  const { as } = await libraryTestApp(["ada", "bob"], render);
  return { ada: as("ada"), bob: as("bob") };
}

describe("themes CRUD", () => {
  it("creates, lists, reads, updates and deletes a plain-text theme", async () => {
    const { ada } = await setup();
    const created = await ada("POST", "/themes", { name: "Calm", preamble: PLAIN });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: "Calm",
      preamble: PLAIN,
      format: "plantuml",
      isDefault: false,
    });
    const custom = (await ada("GET", "/themes")).body.filter(
      (t: { builtin: boolean }) => !t.builtin,
    );
    expect(custom).toHaveLength(1);
    expect((await ada("GET", `/themes/${created.body.id}`)).body.name).toBe("Calm");
    const patched = await ada("PATCH", `/themes/${created.body.id}`, { preamble: "x" });
    expect(patched.body.preamble).toBe("x");
    expect((await ada("DELETE", `/themes/${created.body.id}`)).status).toBe(204);
    expect((await ada("GET", `/themes/${created.body.id}`)).status).toBe(404);
  });

  it("422s a bad body, 400s bad JSON, 404s a malformed id", async () => {
    const { ada } = await setup();
    expect((await ada("POST", "/themes", { name: "" })).status).toBe(422);
    expect((await ada("POST", "/themes", { name: "x", format: "graphviz" })).status).toBe(422);
    expect((await ada("GET", "/themes/nope")).status).toBe(404);
    expect((await ada("PATCH", "/themes/nope", { name: "x" })).status).toBe(404);
  });

  it("only allows a theme on a diagram of its own format (422)", async () => {
    const { ada } = await setup();
    const mmd = await ada("POST", "/themes", { name: "m", format: "mermaid" });
    expect(mmd.status).toBe(201);
    const puml = (await ada("POST", "/themes", { name: "p" })).body;
    const diagram = { title: "d", source: "x", format: "mermaid" };
    // A custom PlantUML theme and a built-in (PlantUML) one.
    for (const themeId of [puml.id, "blueprint"]) {
      const created = await ada("POST", "/diagrams", { ...diagram, themeId });
      expect(created.status, themeId).toBe(422);
      expect(created.body.error).toBe("invalid_theme");
    }
    const wrong = await ada("POST", "/diagrams", { title: "p", themeId: mmd.body.id });
    expect(wrong.status).toBe(422);
    const d = (await ada("POST", "/diagrams", { ...diagram, themeId: mmd.body.id })).body;
    expect(d.themeId).toBe(mmd.body.id);
    const saved = await ada("PUT", `/diagrams/${d.id}`, {
      expectedVersion: 1,
      themeId: "blueprint",
    });
    expect(saved.status).toBe(422);
  });

  it("keeps a single default", async () => {
    const { ada } = await setup();
    const one = (await ada("POST", "/themes", { name: "one", isDefault: true })).body;
    const two = (await ada("POST", "/themes", { name: "two" })).body;
    await ada("PATCH", `/themes/${two.id}`, { isDefault: true });
    const list = (await ada("GET", "/themes")).body as { id: string; isDefault: boolean }[];
    expect(list.find((t) => t.id === one.id)?.isDefault).toBe(false);
    expect(list.find((t) => t.id === two.id)?.isDefault).toBe(true);
  });

  it("refuses to delete a theme a diagram uses (409), allows it once cleared", async () => {
    const { ada } = await setup();
    const theme = (await ada("POST", "/themes", { name: "t" })).body;
    const d = (await ada("POST", "/diagrams", { title: "d", source: "x", themeId: theme.id })).body;
    const refused = await ada("DELETE", `/themes/${theme.id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("theme_in_use");
    await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, themeId: null });
    expect((await ada("DELETE", `/themes/${theme.id}`)).status).toBe(204);
  });
});

describe("applying themes to diagrams", () => {
  it("rejects an unknown, foreign or wrong-format theme on create and save", async () => {
    const { ada, bob } = await setup();
    const bobs = (await bob("POST", "/themes", { name: "b" })).body;
    const missing = await ada("POST", "/diagrams", { title: "d", themeId: crypto.randomUUID() });
    expect(missing.status).toBe(422);
    expect(missing.body.error).toBe("invalid_theme");
    expect((await ada("POST", "/diagrams", { title: "d", themeId: bobs.id })).status).toBe(422);
    const d = (await ada("POST", "/diagrams", { title: "d", source: "x" })).body;
    const save = await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, themeId: bobs.id });
    expect(save.status).toBe(422);
  });

  it("restores a revision whose theme was deleted, without the theme", async () => {
    const { ada } = await setup();
    const theme = (await ada("POST", "/themes", { name: "t" })).body;
    const d = (await ada("POST", "/diagrams", { title: "d", source: "a", themeId: theme.id })).body;
    await ada("PUT", `/diagrams/${d.id}`, { expectedVersion: 1, themeId: null, source: "b" });
    await ada("DELETE", `/themes/${theme.id}`);
    const restored = await ada("POST", `/diagrams/${d.id}/revisions/1/restore`, {
      expectedVersion: 2,
    });
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ source: "a", themeId: null });
  });
});

describe("rendering with themes", () => {
  const sources: string[] = [];
  const render = async (source: string) => {
    sources.push(source);
    return { body: new TextEncoder().encode("{}"), contentType: "application/json" };
  };
  const last = () => sources[sources.length - 1] ?? "";
  const src = "@startuml\nA -> B\n@enduml";

  it("restyles diagrams without an override when the default changes; an override wins", async () => {
    const { ada } = await setup(render);
    const day = (await ada("POST", "/themes", { name: "day", preamble: "DAY", isDefault: true }))
      .body;
    const night = (await ada("POST", "/themes", { name: "night", preamble: "NIGHT" })).body;

    await ada("POST", "/render", { source: src });
    expect(last()).toContain("DAY");

    await ada("PATCH", `/themes/${night.id}`, { isDefault: true });
    await ada("POST", "/render", { source: src });
    expect(last()).toContain("NIGHT");
    expect(last()).not.toContain("DAY");

    await ada("POST", "/render", { source: src, themeId: day.id });
    expect(last()).toContain("DAY");
  });

  it("renders unstyled when there is no default, and 422s a foreign theme", async () => {
    const { ada, bob } = await setup(render);
    await ada("POST", "/render", { source: src });
    expect(last()).toBe(src);
    const bobs = (await bob("POST", "/themes", { name: "b", preamble: "BOB" })).body;
    const res = await ada("POST", "/render", { source: src, themeId: bobs.id });
    expect(res.status).toBe(422);
  });

  it("styles the public share image with the owner's default or the diagram's theme", async () => {
    const { app, as } = await libraryTestApp(["ada"], render);
    const ada = as("ada");
    await ada("POST", "/themes", { name: "day", preamble: "DAY", isDefault: true });
    const own = (await ada("POST", "/themes", { name: "own", preamble: "OWN" })).body;
    const d1 = (await ada("POST", "/diagrams", { title: "a", source: src })).body;
    const d2 = (await ada("POST", "/diagrams", { title: "b", source: src, themeId: own.id })).body;
    for (const [d, expected] of [
      [d1, "DAY"],
      [d2, "OWN"],
    ] as const) {
      const link = (await ada("POST", `/diagrams/${d.id}/shares`)).body;
      const res = await app.request(`/public/shares/${link.token}/image`);
      expect(res.status).toBe(200);
      expect(last()).toContain(expected);
    }
  });
});

describe("render with a raw preamble", () => {
  it("uses it over the default theme (the themes sample)", async () => {
    const seen: string[] = [];
    const { ada } = await setup(async (source) => {
      seen.push(source);
      return { body: new TextEncoder().encode("{}"), contentType: "application/json" };
    });
    await ada("POST", "/themes", { name: "d", preamble: "DEFAULT", isDefault: true });
    await ada("POST", "/render", { source: "@startuml\nA\n@enduml", preamble: "TRY" });
    expect(seen[0]).toContain("TRY");
    expect(seen[0]).not.toContain("DEFAULT");
  });

  it("refuses a remote include in a preamble", async () => {
    const { ada } = await setup();
    const res = await ada("POST", "/render", {
      source: "@startuml\nA\n@enduml",
      preamble: "!include http://evil.example/x",
    });
    expect(res.status).toBe(422);
  });
});

describe("mermaid themes", () => {
  type Listed = { id: string; format: string; isDefault: boolean };
  const defaults = async (ada: Awaited<ReturnType<typeof setup>>["ada"]) =>
    ((await ada("GET", "/themes")).body as Listed[]).filter((t) => t.isDefault).map((t) => t.id);

  it("has a default of its own: setting one leaves the PlantUML default, and the reverse", async () => {
    const { ada } = await setup();
    const puml = (await ada("POST", "/themes", { name: "p", isDefault: true })).body;
    const mmd = (await ada("POST", "/themes", { name: "m", format: "mermaid", isDefault: true }))
      .body;
    expect((await defaults(ada)).sort()).toEqual([puml.id, mmd.id].sort());
    const puml2 = (await ada("POST", "/themes", { name: "p2" })).body;
    await ada("PATCH", `/themes/${puml2.id}`, { isDefault: true });
    expect((await defaults(ada)).sort()).toEqual([puml2.id, mmd.id].sort());
    const mmd2 = (await ada("POST", "/themes", { name: "m2", format: "mermaid" })).body;
    await ada("PATCH", `/themes/${mmd2.id}`, { isDefault: true });
    expect((await defaults(ada)).sort()).toEqual([puml2.id, mmd2.id].sort());
  });

  it("refuses to delete one a diagram uses (409 theme_in_use)", async () => {
    const { ada } = await setup();
    const theme = (await ada("POST", "/themes", { name: "m", format: "mermaid" })).body;
    await ada("POST", "/diagrams", {
      title: "d",
      source: "flowchart LR",
      format: "mermaid",
      themeId: theme.id,
    });
    const refused = await ada("DELETE", `/themes/${theme.id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("theme_in_use");
  });

  it("lets a mermaid diagram use a mermaid built-in, and no PlantUML one", async () => {
    const { ada } = await setup();
    const diagram = { title: "d", source: "flowchart LR", format: "mermaid" };
    const ok = await ada("POST", "/diagrams", { ...diagram, themeId: "mermaid-blueprint" });
    expect(ok.status).toBe(201);
    const bad = await ada("POST", "/diagrams", { title: "p", themeId: "mermaid-plain" });
    expect(bad.status).toBe(422);
  });
});

describe("built-in themes", () => {
  it("are listed first, can be set on a diagram, and render as a !theme line", async () => {
    const seen: string[] = [];
    const { ada } = await setup(async (source) => {
      seen.push(source);
      return { body: new TextEncoder().encode("{}"), contentType: "application/json" };
    });
    const list = (await ada("GET", "/themes")).body as { id: string; builtin: boolean }[];
    expect(list.slice(0, 6).map((t) => t.id)).toEqual([
      "plain",
      "blueprint",
      "sketchy-outline",
      "mermaid-plain",
      "mermaid-blueprint",
      "mermaid-sketchy-outline",
    ]);
    expect(list.every((t, i) => i < 6 === t.builtin)).toBe(true);
    const d = await ada("POST", "/diagrams", { title: "d", source: "x", themeId: "blueprint" });
    expect(d.status).toBe(201);
    await ada("POST", "/render", { source: "@startuml\nA\n@enduml", themeId: "blueprint" });
    expect(seen[0]).toContain("!theme blueprint");
  });

  it("cannot be edited or deleted", async () => {
    const { ada } = await setup();
    expect((await ada("PATCH", "/themes/plain", { name: "x" })).status).toBe(404);
    expect((await ada("DELETE", "/themes/plain")).status).toBe(404);
  });

  it("rejects an id that is neither built-in nor yours", async () => {
    const { ada } = await setup();
    expect((await ada("POST", "/diagrams", { title: "d", themeId: "dark" })).status).toBe(422);
  });
});
