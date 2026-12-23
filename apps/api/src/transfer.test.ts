import { styleToBlock } from "@diagrams/shared";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { libraryTestApp } from "./test-app";

const SRC = "@startuml\nA -> B\n@enduml";

async function setup() {
  const t = await libraryTestApp();
  const call = async (name: string, path: string, init?: RequestInit) => {
    // Reuse the client's cookie by making a throwaway authenticated request through `as`.
    return t.app.request(path, { ...init, headers: { ...init?.headers, cookie: t.cookie(name) } });
  };
  const upload = (name: string, bytes: Uint8Array, field = "file") => {
    const form = new FormData();
    form.set(field, new File([bytes as Uint8Array<ArrayBuffer>], "d.zip"));
    return call(name, "/import", { method: "POST", body: form });
  };
  const exportZip = async (name: string) => {
    const res = await call(name, "/export.zip");
    return { res, files: unzipSync(new Uint8Array(await res.arrayBuffer())) };
  };
  return { ...t, call, upload, exportZip };
}

async function seed(
  ada: Awaited<ReturnType<typeof setup>>["as"] extends (n: string) => infer C ? C : never,
) {
  const work = (await ada("POST", "/folders", { name: "Work" })).body;
  const sub = (await ada("POST", "/folders", { name: "Sub", parentId: work.id })).body;
  await ada("POST", "/diagrams", { title: "Top", source: SRC });
  await ada("POST", "/diagrams", { title: "In work", source: SRC, folderId: work.id });
  await ada("POST", "/diagrams", {
    title: "Deep",
    source: SRC,
    folderId: sub.id,
    themeId: "blueprint",
  });
}

describe("GET /export.zip", () => {
  it("has one .puml per diagram under folders mirroring the tree, with the theme preamble", async () => {
    const t = await setup();
    await seed(t.as("ada"));
    const { res, files } = await t.exportZip("ada");
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(Object.keys(files).sort()).toEqual([
      "Top.puml",
      "Work/In work.puml",
      "Work/Sub/Deep.puml",
    ]);
    expect(strFromU8(files["Work/Sub/Deep.puml"] as Uint8Array)).toBe(
      "@startuml\n!theme blueprint\nA -> B\n@enduml",
    );
    expect(strFromU8(files["Top.puml"] as Uint8Array)).toBe(SRC);
  });

  it("keeps same-titled and unsafe names apart", async () => {
    const t = await setup();
    const ada = t.as("ada");
    await ada("POST", "/diagrams", { title: "a/b", source: SRC });
    await ada("POST", "/diagrams", { title: "dup", source: SRC });
    await ada("POST", "/diagrams", { title: "dup", source: SRC });
    await ada("POST", "/diagrams", { title: "..", source: SRC });
    const { files } = await t.exportZip("ada");
    expect(Object.keys(files).sort()).toEqual(["_.puml", "a_b.puml", "dup (2).puml", "dup.puml"]);
  });

  it("only contains the signed-in user's diagrams", async () => {
    const t = await setup();
    await seed(t.as("ada"));
    const { files } = await t.exportZip("bob");
    expect(Object.keys(files)).toEqual([]);
  });

  it("needs a session", async () => {
    const t = await setup();
    expect((await t.app.request("/export.zip")).status).toBe(401);
    expect((await t.app.request("/import", { method: "POST" })).status).toBe(401);
  });
});

describe("POST /import", () => {
  it("recreates the exported tree, theme included, and a second import adds nothing", async () => {
    const t = await setup();
    await seed(t.as("ada"));
    const zip = zipSync((await t.exportZip("ada")).files);

    const first = await t.upload("bob", zip);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      foldersCreated: 2,
      diagramsCreated: 3,
      diagramsSkipped: 0,
      filesIgnored: 0,
    });
    const bob = t.as("bob");
    const folders = (await bob("GET", "/folders")).body as { name: string }[];
    expect(folders.map((f) => f.name).sort()).toEqual(["Sub", "Work"]);
    const diagrams = (await bob("GET", "/diagrams")).body as {
      id: string;
      title: string;
      themeId: string | null;
    }[];
    expect(diagrams.map((d) => d.title).sort()).toEqual(["Deep", "In work", "Top"]);
    const deep = diagrams.find((d) => d.title === "Deep");
    expect(deep?.themeId).toBe("blueprint");
    expect(((await bob("GET", `/diagrams/${deep?.id}`)).body as { source: string }).source).toBe(
      SRC,
    );

    const second = await t.upload("bob", zip);
    expect(await second.json()).toEqual({
      foldersCreated: 0,
      diagramsCreated: 0,
      diagramsSkipped: 3,
      filesIgnored: 0,
    });
    expect((await bob("GET", "/diagrams")).body).toHaveLength(3);
    expect((await bob("GET", "/folders")).body).toHaveLength(2);
  });

  it("round-trips into the same account without duplicates", async () => {
    const t = await setup();
    await seed(t.as("ada"));
    const zip = zipSync((await t.exportZip("ada")).files);
    const res = await t.upload("ada", zip);
    expect(((await res.json()) as { diagramsCreated: number }).diagramsCreated).toBe(0);
    expect((await t.as("ada")("GET", "/diagrams")).body).toHaveLength(3);
  });

  it("ignores files with an unknown extension", async () => {
    const t = await setup();
    const zip = zipSync({
      "readme.txt": strToU8("hi"),
      "a/pic.png": strToU8("x"),
      "a/real.PUML": strToU8(SRC),
      noext: strToU8("x"),
    });
    const res = await t.upload("ada", zip);
    expect(await res.json()).toEqual({
      foldersCreated: 1,
      diagramsCreated: 1,
      diagramsSkipped: 0,
      filesIgnored: 3,
    });
  });

  it("rejects path traversal and absolute names with 422 and imports nothing", async () => {
    const t = await setup();
    for (const name of [
      "../evil.puml",
      "a/../../evil.puml",
      "/abs.puml",
      "a\\b.puml",
      "../x.txt",
    ]) {
      const res = await t.upload("ada", zipSync({ "ok.puml": strToU8(SRC), [name]: strToU8(SRC) }));
      expect(res.status, name).toBe(422);
    }
    expect((await t.as("ada")("GET", "/diagrams")).body).toEqual([]);
  });

  it("rejects an upload over the size limit with 413", async () => {
    const t = await setup();
    const big = new Uint8Array(11 * 1024 * 1024);
    crypto.getRandomValues(big.subarray(0, 65536));
    const res = await t.upload("ada", big);
    expect(res.status).toBe(413);
  });

  it("rejects a zip that expands past the limits with 413", async () => {
    const t = await setup();
    const bomb = zipSync({ "a.puml": new Uint8Array(2_000_000) });
    expect(bomb.byteLength).toBeLessThan(100_000);
    expect((await t.upload("ada", bomb)).status).toBe(413);
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 5001; i++) many[`f${i}.txt`] = new Uint8Array(0);
    expect((await t.upload("ada", zipSync(many))).status).toBe(413);
  });

  it("rejects a file that is not a zip, and a missing file field, with 422", async () => {
    const t = await setup();
    expect((await t.upload("ada", strToU8("not a zip"))).status).toBe(422);
    expect((await t.upload("ada", zipSync({}), "other")).status).toBe(422);
  });

  it("puts imported data under the signed-in user only", async () => {
    const t = await setup();
    await t.upload("ada", zipSync({ "f/x.puml": strToU8(SRC) }));
    const bob = t.as("bob");
    expect((await bob("GET", "/diagrams")).body).toEqual([]);
    expect((await bob("GET", "/folders")).body).toEqual([]);
    expect((await t.as("ada")("GET", "/diagrams")).body).toHaveLength(1);
  });
});

describe("Mermaid in the zip", () => {
  const MMD = "flowchart LR\n  A --> B";
  type Listed = { title: string; format: string };
  const formats = (list: Listed[]) => list.map((d) => `${d.title}:${d.format}`).sort();

  it("imports .puml and .mmd with their format and ignores the rest", async () => {
    const t = await setup();
    const zip = zipSync({
      "a.puml": strToU8(SRC),
      "b.mmd": strToU8(MMD),
      "c.MMD": strToU8(MMD),
      "d.mermaid": strToU8(MMD),
    });
    expect(await (await t.upload("ada", zip)).json()).toMatchObject({
      diagramsCreated: 3,
      filesIgnored: 1,
    });
    const list = (await t.as("ada")("GET", "/diagrams")).body as Listed[];
    expect(formats(list)).toEqual(["a:plantuml", "b:mermaid", "c:mermaid"]);
  });

  it("keeps every format through export and re-import, same titles included", async () => {
    const t = await setup();
    const ada = t.as("ada");
    await ada("POST", "/diagrams", { title: "Same", source: SRC });
    await ada("POST", "/diagrams", {
      title: "Same",
      source: MMD,
      format: "mermaid",
      style: { accent: "#336699" },
    });
    const { files } = await t.exportZip("ada");
    expect(Object.keys(files).sort()).toEqual(["Same.mmd", "Same.puml"]);
    // PlantUML style lines would break a Mermaid file.
    expect(strFromU8(files["Same.mmd"] as Uint8Array)).toBe(MMD);

    expect(await (await t.upload("bob", zipSync(files))).json()).toMatchObject({
      diagramsCreated: 2,
      diagramsSkipped: 0,
    });
    const list = (await t.as("bob")("GET", "/diagrams")).body as Listed[];
    expect(formats(list)).toEqual(["Same:mermaid", "Same:plantuml"]);
    expect(await (await t.upload("bob", zipSync(files))).json()).toMatchObject({
      diagramsCreated: 0,
      diagramsSkipped: 2,
    });
  });
});

describe("diagram styles in the zip", () => {
  const STYLE = { accent: "#336699", componentFill: "#ABCDEF", fontSize: 18, shadows: true };
  const BLOCK = styleToBlock(STYLE);

  async function roundTrip(input: { source: string; themeId?: string; style?: object }) {
    const t = await setup();
    await t.as("ada")("POST", "/diagrams", { title: "S", ...input });
    const { files } = await t.exportZip("ada");
    const text = strFromU8(files["S.puml"] as Uint8Array);
    await t.upload("bob", zipSync(files));
    const bob = t.as("bob");
    const [summary] = (await bob("GET", "/diagrams")).body as { id: string }[];
    const back = (await bob("GET", `/diagrams/${summary?.id}`)).body as {
      source: string;
      themeId: string | null;
      style: object;
    };
    const again = strFromU8((await t.exportZip("bob")).files["S.puml"] as Uint8Array);
    expect(again).toBe(text);
    return { text, back };
  }

  it("writes the marked block after @startuml and reads it back", async () => {
    const { text, back } = await roundTrip({ source: SRC, style: STYLE });
    expect(text).toBe(`@startuml\n${BLOCK}\nA -> B\n@enduml`);
    expect(back).toMatchObject({ source: SRC, style: STYLE, themeId: null });
  });

  it("writes the style after the theme line", async () => {
    const { text, back } = await roundTrip({ source: SRC, themeId: "blueprint", style: STYLE });
    expect(text).toBe(`@startuml\n!theme blueprint\n${BLOCK}\nA -> B\n@enduml`);
    expect(back).toMatchObject({ source: SRC, style: STYLE, themeId: "blueprint" });
  });

  it("keeps the source's own theme line below the style, as when rendering", async () => {
    const source = "@startuml\n!theme blueprint\nA -> B\n@enduml";
    const { text, back } = await roundTrip({ source, style: STYLE });
    expect(text).toBe(`@startuml\n${BLOCK}\n!theme blueprint\nA -> B\n@enduml`);
    expect(back).toMatchObject({ source, style: STYLE, themeId: null });
  });

  it("keeps the style of a source without @startuml", async () => {
    const { back } = await roundTrip({ source: "A -> B", style: STYLE });
    expect(back).toMatchObject({ source: "A -> B", style: STYLE });
  });

  it.each([
    ["' c\n@startuml\nA -> B\n@enduml", "blueprint"],
    ["@startmindmap\n* a\n@endmindmap", "blueprint"],
    ["A -> B", "blueprint"],
    ["!theme blueprint\nA -> B", undefined],
  ])("round-trips a styled source not opening with @startuml: %j (%s)", async (source, themeId) => {
    const { back } = await roundTrip({ source, themeId, style: STYLE });
    expect(back).toMatchObject({ source, style: STYLE, themeId: themeId ?? null });
  });

  it("leaves the theme line of an unstyled source without @startuml where it is", async () => {
    const source = "!theme blueprint\nA -> B";
    const { back } = await roundTrip({ source });
    expect(back).toMatchObject({ source, style: {}, themeId: null });
  });

  it("leaves a block it cannot turn into a style in the source", async () => {
    const source = [
      "@startuml",
      "' visual style start",
      "skinparam backgroundColor #101010",
      "skinparam somethingElse 1",
      "' visual style end",
      "A -> B",
      "@enduml",
    ].join("\n");
    const { back } = await roundTrip({ source });
    expect(back).toMatchObject({ source, style: {} });
  });
});
