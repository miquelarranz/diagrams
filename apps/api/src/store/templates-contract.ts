import { createTemplateSchema, MAX_SOURCE_LENGTH, updateTemplateSchema } from "@diagrams/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { DuplicateTemplateNameError, type TemplateStore } from "./templates";

/** Behaviour every `TemplateStore` must have. `newUser` gives a fresh user id. */
export function templateStoreContract(
  name: string,
  make: () => Promise<{ store: TemplateStore; newUser: () => Promise<string> }>,
) {
  describe(`TemplateStore contract: ${name}`, () => {
    let store: TemplateStore;
    let a: string;
    let b: string;

    beforeEach(async () => {
      const made = await make();
      store = made.store;
      a = await made.newUser();
      b = await made.newUser();
    });

    const input = (over: Partial<Parameters<TemplateStore["create"]>[1]> = {}) => ({
      name: "Service",
      format: "plantuml" as "plantuml" | "mermaid",
      title: "New service",
      source: "@startuml\nA -> B\n@enduml\n",
      ...over,
    });

    it("stores the Mermaid format and can change it", async () => {
      const t = await store.create(a, input({ format: "mermaid", source: "flowchart LR" }));
      expect(t.format).toBe("mermaid");
      expect((await store.get(a, t.id))?.format).toBe("mermaid");
      expect((await store.list(a))[0]?.format).toBe("mermaid");
      expect((await store.update(a, t.id, { format: "plantuml" }))?.format).toBe("plantuml");
      expect((await store.update(a, t.id, { format: "mermaid" }))?.format).toBe("mermaid");
    });

    it("creates, reads, updates and deletes", async () => {
      const t = await store.create(a, input());
      expect(t).toMatchObject({ name: "Service", format: "plantuml", builtin: false });
      expect(await store.get(a, t.id)).toEqual(t);
      const u = await store.update(a, t.id, { name: "Svc", title: "T", source: "x" });
      expect(u).toMatchObject({ name: "Svc", title: "T", source: "x" });
      expect(await store.delete(a, t.id)).toBe(true);
      expect(await store.get(a, t.id)).toBeNull();
      expect(await store.delete(a, t.id)).toBe(false);
    });

    it("lists by name", async () => {
      await store.create(a, input({ name: "b" }));
      await store.create(a, input({ name: "a" }));
      expect((await store.list(a)).map((t) => t.name)).toEqual(["a", "b"]);
    });

    it("rejects a duplicate name for the same user, ignoring case and spaces", async () => {
      await store.create(a, input({ name: "Service" }));
      await expect(store.create(a, input({ name: "service" }))).rejects.toBeInstanceOf(
        DuplicateTemplateNameError,
      );
      await expect(store.create(a, input({ name: "  SERVICE " }))).rejects.toBeInstanceOf(
        DuplicateTemplateNameError,
      );
      expect(await store.list(a)).toHaveLength(1);
    });

    it("rejects renaming onto an existing name, but allows keeping or re-casing its own", async () => {
      const one = await store.create(a, input({ name: "one" }));
      await store.create(a, input({ name: "two" }));
      await expect(store.update(a, one.id, { name: "TWO" })).rejects.toBeInstanceOf(
        DuplicateTemplateNameError,
      );
      expect((await store.update(a, one.id, { name: "One" }))?.name).toBe("One");
      expect((await store.get(a, one.id))?.name).toBe("One");
    });

    it("frees the name when a template is deleted", async () => {
      const t = await store.create(a, input());
      await store.delete(a, t.id);
      await expect(store.create(a, input())).resolves.toMatchObject({ name: "Service" });
    });

    it("allows the same name for different users", async () => {
      await store.create(a, input());
      await expect(store.create(b, input())).resolves.toMatchObject({ name: "Service" });
    });

    it("never shows or changes another user's templates", async () => {
      const t = await store.create(a, input());
      expect(await store.list(b)).toEqual([]);
      expect(await store.get(b, t.id)).toBeNull();
      expect(await store.update(b, t.id, { name: "x" })).toBeNull();
      expect(await store.delete(b, t.id)).toBe(false);
      expect((await store.get(a, t.id))?.name).toBe("Service");
    });
  });
}

describe("template schemas", () => {
  const ok = { name: "n", title: "t", source: "s" };
  it("accepts a valid template and defaults the format", () => {
    expect(createTemplateSchema.parse(ok).format).toBe("plantuml");
  });
  it("bounds name and title to 1-100 characters after trimming", () => {
    for (const key of ["name", "title"] as const) {
      expect(createTemplateSchema.safeParse({ ...ok, [key]: "   " }).success).toBe(false);
      expect(createTemplateSchema.safeParse({ ...ok, [key]: "" }).success).toBe(false);
      expect(createTemplateSchema.safeParse({ ...ok, [key]: "x".repeat(100) }).success).toBe(true);
      expect(createTemplateSchema.safeParse({ ...ok, [key]: "x".repeat(101) }).success).toBe(false);
      expect(updateTemplateSchema.safeParse({ [key]: "x".repeat(101) }).success).toBe(false);
    }
  });
  it("bounds the source to the maximum diagram size", () => {
    const at = createTemplateSchema.safeParse({ ...ok, source: "x".repeat(MAX_SOURCE_LENGTH) });
    expect(at.success).toBe(true);
    const over = createTemplateSchema.safeParse({
      ...ok,
      source: "x".repeat(MAX_SOURCE_LENGTH + 1),
    });
    expect(over.success).toBe(false);
  });
});
