import { describe, expect, it } from "vitest";
import { assertBelowCap, assertWithinSize, LimitError, type Limits } from "./limits";

const limits: Limits = {
  maxDiagrams: 2,
  maxSourceBytes: 10,
  maxRevisionsPerDiagram: 3,
  maxActiveShareLinks: 1,
};

describe("limits", () => {
  it("allows usage under the cap and rejects at it, naming the limit", () => {
    expect(() => assertBelowCap(limits, "maxDiagrams", 1)).not.toThrow();
    expect(() => assertBelowCap(limits, "maxDiagrams", 2)).toThrow(LimitError);
    expect(() => assertBelowCap(limits, "maxActiveShareLinks", 1)).toThrow(/share links.*1/);
  });
  it("checks sizes inclusively", () => {
    expect(() => assertWithinSize(limits, "maxSourceBytes", 10)).not.toThrow();
    expect(() => assertWithinSize(limits, "maxSourceBytes", 11)).toThrow(/source size.*10/);
  });
});
