import type { DiagramSummary, Folder } from "@diagrams/shared";
import { describe, expect, it } from "vitest";
import { buildTree, isInside } from "./tree";

const folder = (id: string, name: string, parentId: string | null = null): Folder => ({
  id,
  name,
  parentId,
  createdAt: "",
  updatedAt: "",
});
const diagram = (id: string, title: string, folderId: string | null = null): DiagramSummary => ({
  id,
  title,
  folderId,
  format: "plantuml",
  version: 1,
  themeId: null,
  createdAt: "",
  updatedAt: "",
});

describe("buildTree", () => {
  it("nests, puts folders before diagrams and sorts by name", () => {
    const tree = buildTree(
      [folder("b", "Beta"), folder("a", "alpha"), folder("c", "Child", "a")],
      [diagram("d1", "Zed"), diagram("d2", "In child", "c")],
    );
    expect(tree.map((n) => n.kind)).toEqual(["folder", "folder", "diagram"]);
    const first = tree[0];
    expect(first?.kind === "folder" && first.folder.name).toBe("alpha");
    expect(first?.kind === "folder" && first.children[0]?.kind).toBe("folder");
  });

  it("moves orphans to the root", () => {
    expect(buildTree([], [diagram("d", "Lost", "missing")])).toHaveLength(1);
  });
});

describe("isInside", () => {
  const fs = [folder("a", "A"), folder("b", "B", "a"), folder("c", "C", "b")];
  it("detects self and descendants", () => {
    expect(isInside(fs, "a", "a")).toBe(true);
    expect(isInside(fs, "c", "a")).toBe(true);
    expect(isInside(fs, "a", "c")).toBe(false);
    expect(isInside(fs, null, "a")).toBe(false);
  });
});
