import type { ApiError } from "@diagrams/shared";
import type { LimitError } from "../limits";

export const error = (code: string, message: string): ApiError => ({ error: code, message });

/** Body for a `LimitError`: the usual error shape plus the limit's name and value. */
export const limitError = (e: LimitError) => ({
  ...error("limit_exceeded", e.message),
  limit: e.limit,
  max: e.max,
});
