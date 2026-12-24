import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempData } from "./fs-store-test-helpers";
import { templateStoreContract } from "./templates-contract";
import { createFsTemplateStore } from "./templates-fs";

const make = tempData();

templateStoreContract("filesystem", async () => {
  const { root, owner, newUser } = await make();
  return { store: createFsTemplateStore(root, owner), newUser };
});

describe("filesystem template store", () => {
  it("writes one file per template, keeps them across a restart and skips malformed files", async () => {
    const { root, owner } = await make();
    const t = await createFsTemplateStore(root, owner).create(owner, {
      name: "Service",
      format: "plantuml",
      title: "T",
      source: "s",
      isDefault: false,
    });
    const dir = path.join(root, ".diagrams/templates");
    expect(JSON.parse(await readFile(path.join(dir, `${t.id}.json`), "utf8"))).toMatchObject({
      name: "Service",
    });
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "broken.json"), "{nope");
    await writeFile(path.join(dir, "bad-shape.json"), JSON.stringify({ id: "bad-shape" }));
    const again = createFsTemplateStore(root, owner);
    expect((await again.list(owner)).map((x) => x.name)).toEqual(["Service"]);
    expect(await again.get(owner, t.id)).toEqual(t);
  });
});
