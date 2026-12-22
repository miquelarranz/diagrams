import { buildPreamble, styleToBlock, THEMES } from "@diagrams/shared";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { libraryTestApp } from "./test-app";

const SRC = "@startuml\nA -> B\n@enduml";
const STYLE = { background: "#101010", fontSize: 18 };
const THEME = "skinparam backgroundColor #EEEEEE";

async function setup() {
  const sent: string[] = [];
  const t = await libraryTestApp(["ada"], async (source) => {
    sent.push(source);
    return { body: new TextEncoder().encode("<svg/>"), contentType: "image/svg+xml" };
  });
  const ada = t.as("ada");
  const theme = (
    await ada("POST", "/themes", { name: "Mine", format: "plantuml", preamble: THEME })
  ).body;
  const renderBody = async (body: object) => {
    const res = await t.app.request("/render", {
      method: "POST",
      headers: { cookie: t.cookie("ada"), "content-type": "application/json" },
      body: JSON.stringify({ source: SRC, ...body }),
    });
    return res.status;
  };
  const shareImage = async (diagramId: string) => {
    const { token } = (await ada("POST", `/diagrams/${diagramId}/shares`)).body;
    return (await t.app.request(`/public/shares/${token}/image`)).status;
  };
  return { ...t, ada, theme, sent, renderBody, shareImage };
}

const styled = `@startuml\n${THEME}\n${styleToBlock(STYLE)}\nA -> B\n@enduml`;

describe("a diagram's style when rendering", () => {
  it("puts the theme text first and the style lines after", async () => {
    const t = await setup();
    expect(await t.renderBody({ themeId: t.theme.id, style: STYLE })).toBe(200);
    expect(t.sent).toEqual([styled]);
  });

  it("applies the style over the default theme and with no theme at all", async () => {
    const t = await setup();
    await t.renderBody({ style: STYLE });
    await t.ada("PATCH", `/themes/${t.theme.id}`, { isDefault: true });
    await t.renderBody({ style: STYLE });
    expect(t.sent).toEqual([`@startuml\n${styleToBlock(STYLE)}\nA -> B\n@enduml`, styled]);
  });

  it("lets a given preamble win over the style", async () => {
    const t = await setup();
    await t.renderBody({ themeId: t.theme.id, style: STYLE, preamble: "skinparam x 1" });
    expect(t.sent).toEqual(["@startuml\nskinparam x 1\nA -> B\n@enduml"]);
  });

  it("renders a diagram with no style as before", async () => {
    const t = await setup();
    await t.renderBody({ themeId: t.theme.id, style: {} });
    await t.renderBody({});
    expect(t.sent).toEqual([`@startuml\n${THEME}\nA -> B\n@enduml`, SRC]);
  });

  it("returns 400 for an invalid style", async () => {
    const t = await setup();
    expect(await t.renderBody({ style: { background: "red" } })).toBe(400);
    expect(await t.renderBody({ style: { nope: 1 } })).toBe(400);
    expect(await t.renderBody({ style: "x", preamble: "" })).toBe(400);
    expect(t.sent).toEqual([]);
  });

  it("shows the style on a public share link, the same as rendering unsaved changes", async () => {
    const t = await setup();
    const d = (
      await t.ada("POST", "/diagrams", {
        title: "D",
        source: SRC,
        themeId: t.theme.id,
        style: STYLE,
      })
    ).body;
    await t.renderBody({ themeId: t.theme.id, style: STYLE });
    expect(await t.shareImage(d.id)).toBe(200);
    expect(t.sent).toEqual([styled, styled]);
  });

  describe.each([
    ["a comment before @startuml", "' c\n@startuml\nA -> B\n@enduml"],
    ["no @startuml", "A -> B"],
  ])("a source with %s", (_, source) => {
    it.each([null, "blueprint"])(
      "is rendered and shared as its export is written (theme %s)",
      async (themeId) => {
        const t = await setup();
        const d = (await t.ada("POST", "/diagrams", { title: "D", source, themeId, style: STYLE }))
          .body;
        await t.renderBody({ source, themeId: themeId ?? undefined, style: STYLE });
        await t.shareImage(d.id);
        const res = await t.app.request("/export.zip", { headers: { cookie: t.cookie("ada") } });
        const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
        const exported = strFromU8(files["D.puml"] as Uint8Array);
        expect(exported).toContain(styleToBlock(STYLE));
        expect(t.sent).toEqual([exported, exported]);
      },
    );

    it("renders as before with a theme and no style", async () => {
      const t = await setup();
      await t.renderBody({ source, themeId: t.theme.id });
      expect(t.sent).toEqual([source]);
    });
  });
});

describe("a theme saved from a diagram's style", () => {
  const sources = [SRC, "' c\n@startuml\nA -> B\n@enduml", "A -> B"];

  it.each([
    ["a custom theme", "custom"],
    ["a built-in theme", "blueprint"],
    ["no theme", null],
  ])("renders each source as %s plus the style did", async (_, base) => {
    const t = await setup();
    const themeId = base === "custom" ? t.theme.id : base;
    const text = base === "custom" ? THEME : (THEMES.find((x) => x.id === base)?.preamble ?? "");
    const saved = (
      await t.ada("POST", "/themes", { name: "Saved", preamble: buildPreamble(STYLE, text) })
    ).body;
    for (const source of sources) {
      await t.renderBody({ source, themeId: themeId ?? undefined, style: STYLE });
      await t.renderBody({ source, themeId: saved.id, style: {} });
      const [before, after] = t.sent.slice(-2);
      expect(before).toContain(styleToBlock(STYLE));
      expect(after).toBe(before);
    }
  });
});
