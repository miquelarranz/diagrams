import { beforeEach, describe, expect, it } from "vitest";
import type { ThemeStore } from "./themes";

/** Behaviour every `ThemeStore` must have. `newUser` gives a fresh user id. */
export function themeStoreContract(
  name: string,
  make: () => Promise<{ store: ThemeStore; newUser: () => Promise<string> }>,
) {
  describe(`ThemeStore contract: ${name}`, () => {
    let store: ThemeStore;
    let a: string;
    let b: string;

    beforeEach(async () => {
      const made = await make();
      store = made.store;
      a = await made.newUser();
      b = await made.newUser();
    });

    const input = (over: Partial<Parameters<ThemeStore["create"]>[1]> = {}) => ({
      name: "Dark",
      format: "plantuml" as "plantuml" | "mermaid",
      preamble: "skinparam backgroundColor #111",
      isDefault: false,
      ...over,
    });

    it("creates, reads, updates and deletes", async () => {
      const t = await store.create(a, input());
      expect(t).toMatchObject({ name: "Dark", format: "plantuml", isDefault: false });
      expect(await store.get(a, t.id)).toEqual(t);
      const u = await store.update(a, t.id, {
        name: "Night",
        preamble: "skinparam shadowing false",
      });
      expect(u).toMatchObject({ name: "Night", preamble: "skinparam shadowing false" });
      expect(await store.delete(a, t.id)).toBe(true);
      expect(await store.get(a, t.id)).toBeNull();
      expect(await store.delete(a, t.id)).toBe(false);
    });

    it("stores Mermaid themes, with a default of their own", async () => {
      const puml = await store.create(a, input({ name: "p", isDefault: true }));
      const mmd = await store.create(
        a,
        input({ name: "m", format: "mermaid", preamble: "%%{init: {}}%%", isDefault: true }),
      );
      expect(mmd.format).toBe("mermaid");
      expect((await store.get(a, mmd.id))?.format).toBe("mermaid");
      expect((await store.getDefault(a, "mermaid"))?.id).toBe(mmd.id);
      expect((await store.getDefault(a, "plantuml"))?.id).toBe(puml.id);
    });

    it("lists by name", async () => {
      await store.create(a, input({ name: "b" }));
      await store.create(a, input({ name: "a" }));
      expect((await store.list(a)).map((t) => t.name)).toEqual(["a", "b"]);
    });

    it("keeps one default per format: setting a new one clears the old", async () => {
      const one = await store.create(a, input({ name: "one", isDefault: true }));
      const two = await store.create(a, input({ name: "two" }));
      expect((await store.getDefault(a, "plantuml"))?.id).toBe(one.id);
      await store.update(a, two.id, { isDefault: true });
      expect((await store.getDefault(a, "plantuml"))?.id).toBe(two.id);
      expect((await store.get(a, one.id))?.isDefault).toBe(false);
      const three = await store.create(a, input({ name: "three", isDefault: true }));
      expect((await store.getDefault(a, "plantuml"))?.id).toBe(three.id);
      expect((await store.list(a)).filter((t) => t.isDefault)).toHaveLength(1);
    });

    it("can unset the default", async () => {
      const t = await store.create(a, input({ isDefault: true }));
      await store.update(a, t.id, { isDefault: false });
      expect(await store.getDefault(a, "plantuml")).toBeNull();
    });

    it("never shows or changes another user's themes", async () => {
      const t = await store.create(a, input({ isDefault: true }));
      expect(await store.list(b)).toEqual([]);
      expect(await store.get(b, t.id)).toBeNull();
      expect(await store.getDefault(b, "plantuml")).toBeNull();
      expect(await store.update(b, t.id, { name: "x" })).toBeNull();
      expect(await store.delete(b, t.id)).toBe(false);
      expect((await store.get(a, t.id))?.name).toBe("Dark");
      // B's default does not clear A's.
      await store.create(b, input({ isDefault: true }));
      expect((await store.getDefault(a, "plantuml"))?.id).toBe(t.id);
    });
  });
}
