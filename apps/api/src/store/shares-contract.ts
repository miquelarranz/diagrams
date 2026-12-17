import { beforeEach, describe, expect, it } from "vitest";
import type { ShareStore } from "./shares";

/** Behaviour every `ShareStore` must have. `newDiagram` makes a diagram row owned by the user. */
export function shareStoreContract(
  name: string,
  make: () => Promise<{
    store: ShareStore;
    newUser: () => Promise<string>;
    newDiagram: (userId: string) => Promise<string>;
  }>,
) {
  describe(`ShareStore contract: ${name}`, () => {
    let store: ShareStore;
    let a: string;
    let b: string;
    let diagram: string;
    let t1: string;
    let t2: string;

    beforeEach(async () => {
      const made = await make();
      store = made.store;
      a = await made.newUser();
      b = await made.newUser();
      diagram = await made.newDiagram(a);
      // Tokens are globally unique in Postgres: fresh ones per test keep runs independent.
      t1 = crypto.randomUUID();
      t2 = crypto.randomUUID();
    });

    it("inserts, lists newest first and finds by token", async () => {
      await store.insert(a, diagram, t1);
      const second = await store.insert(a, diagram, t2);
      expect(second).toMatchObject({ token: t2, diagramId: diagram });
      expect((await store.list(a, diagram)).map((l) => l.token)).toEqual([t2, t1]);
      expect(await store.find(t1)).toEqual({ userId: a, diagramId: diagram });
      expect(await store.find("nope")).toBeNull();
    });

    it("hides links from other users", async () => {
      await store.insert(a, diagram, t1);
      expect(await store.list(b, diagram)).toEqual([]);
      expect(await store.revoke(b, diagram, t1)).toBe(false);
      expect(await store.find(t1)).not.toBeNull();
    });

    it("counts a user's links across diagrams", async () => {
      expect(await store.countByUser(a)).toBe(0);
      await store.insert(a, diagram, t1);
      await store.insert(a, diagram, t2);
      expect(await store.countByUser(a)).toBe(2);
      expect(await store.countByUser(b)).toBe(0);
      await store.revoke(a, diagram, t1);
      expect(await store.countByUser(a)).toBe(1);
    });

    it("revokes a link once", async () => {
      await store.insert(a, diagram, t1);
      expect(await store.revoke(a, diagram, t1)).toBe(true);
      expect(await store.find(t1)).toBeNull();
      expect(await store.revoke(a, diagram, t1)).toBe(false);
    });
  });
}
