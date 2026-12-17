import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempData } from "./fs-store-test-helpers";
import { themeStoreContract } from "./themes-contract";
import { createFsThemeStore } from "./themes-fs";

const make = tempData();

themeStoreContract("filesystem", async () => {
  const { root, owner, newUser } = await make();
  return { store: createFsThemeStore(root, owner), newUser };
});

describe("filesystem theme store", () => {
  it("writes themes to .diagrams/themes and reads hand-made ones", async () => {
    const { root, owner } = await make();
    const store = createFsThemeStore(root, owner);
    const t = await store.create(owner, {
      name: "Dark",
      format: "plantuml",
      preamble: "skinparam backgroundColor #111",
      isDefault: true,
    });
    const file = path.join(root, ".diagrams/themes", `${t.id}.json`);
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ name: "Dark" });

    const id = "5b3f5a52-7a4c-4c0e-9d2b-0a1b2c3d4e5f";
    const handmade = { ...t, id, name: "Hand", isDefault: false };
    await writeFile(path.join(root, ".diagrams/themes", `${id}.json`), JSON.stringify(handmade));
    await writeFile(path.join(root, ".diagrams/themes", "broken.json"), "{nope");
    expect((await createFsThemeStore(root, owner).list(owner)).map((x) => x.name)).toEqual([
      "Dark",
      "Hand",
    ]);
    expect((await readdir(path.join(root, ".diagrams/themes"))).length).toBe(3);
  });
});
