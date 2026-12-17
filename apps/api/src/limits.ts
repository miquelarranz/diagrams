export interface Limits {
  maxDiagrams: number;
  maxSourceBytes: number;
  maxRevisionsPerDiagram: number;
  maxActiveShareLinks: number;
}

export type LimitName = keyof Limits;

const LABEL: Record<LimitName, string> = {
  maxDiagrams: "diagrams per user",
  maxSourceBytes: "source size in bytes",
  maxRevisionsPerDiagram: "revisions per diagram",
  maxActiveShareLinks: "active share links per user",
};

/** A per-user cap was hit. Handlers answer it with `limitErrorResponse` (HTTP 422). */
export class LimitError extends Error {
  constructor(
    readonly limit: LimitName,
    readonly max: number,
  ) {
    super(`Limit reached: ${LABEL[limit]} is capped at ${max}.`);
    this.name = "LimitError";
  }
}

/** Throws `LimitError` when `current` is already at the cap (use before adding one more). */
export function assertBelowCap(limits: Limits, limit: LimitName, current: number): void {
  if (current >= limits[limit]) throw new LimitError(limit, limits[limit]);
}

/** Throws `LimitError` when `size` is over the cap (use for sizes). */
export function assertWithinSize(limits: Limits, limit: LimitName, size: number): void {
  if (size > limits[limit]) throw new LimitError(limit, limits[limit]);
}

export const limitErrorBody = (e: LimitError) => ({
  error: e.message,
  limit: e.limit,
  max: e.max,
});
