import { z } from "zod";
import { diagramFormatSchema, MAX_SOURCE_LENGTH } from "./library";

/** A template: a starter diagram (title and source) a user can create new diagrams from. Built-ins are in `STARTER_TEMPLATES`. */
export const templateSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** True for the built-in starters; they cannot be edited or deleted. */
  builtin: z.boolean().default(false),
  format: diagramFormatSchema.default("plantuml"),
  /** Title given to a new diagram made from it. */
  title: z.string(),
  source: z.string(),
  createdAt: z.string().default(""),
  updatedAt: z.string().default(""),
});
export type Template = z.infer<typeof templateSchema>;

const name = z.string().trim().min(1).max(100);
const title = z.string().trim().min(1).max(100);
const source = z.string().max(MAX_SOURCE_LENGTH);

export const createTemplateSchema = z.object({
  name,
  format: diagramFormatSchema.default("plantuml"),
  title,
  source,
});
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export const updateTemplateSchema = z.object({
  name: name.optional(),
  format: diagramFormatSchema.optional(),
  title: title.optional(),
  source: source.optional(),
});
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;

/** The key names are unique by: trimmed and lower-cased. */
export const templateNameKey = (n: string): string => n.trim().toLowerCase();
