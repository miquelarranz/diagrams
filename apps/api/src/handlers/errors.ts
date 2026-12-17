import type { ApiError } from "@diagrams/shared";

export const error = (code: string, message: string): ApiError => ({ error: code, message });
