import {
  type CreateTemplateInput,
  type DiagramFormat,
  STARTER_TEMPLATES,
  type Template,
  type UpdateTemplateInput,
} from "@diagrams/shared";
import { z } from "zod";
import { DuplicateTemplateNameError, type TemplateStore } from "../store/templates";

export type TemplateErrorKind = "not_found" | "duplicate_name";

export class TemplateError extends Error {
  constructor(
    readonly kind: TemplateErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const BUILTINS: readonly Template[] = STARTER_TEMPLATES.map((t) => ({
  ...t,
  builtin: true,
  isDefault: false,
  createdAt: "",
  updatedAt: "",
}));

/** Rules for templates. No HTTP, no SQL. Every call is for one user. */
export function createTemplateService(deps: { templates: TemplateStore }) {
  const { templates } = deps;
  const notFound = () => new TemplateError("not_found", "template not found");
  // The store throws its own duplicate error; surface it as a service error.
  const guarded = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (err) {
      if (err instanceof DuplicateTemplateNameError) {
        throw new TemplateError("duplicate_name", err.message);
      }
      throw err;
    }
  };

  return {
    /** The built-in templates, then the user's own. */
    async list(userId: string): Promise<Template[]> {
      return [...BUILTINS, ...(await templates.list(userId))];
    },

    async get(userId: string, id: string): Promise<Template> {
      const builtin = BUILTINS.find((t) => t.id === id);
      if (builtin) return builtin;
      if (!z.uuid().safeParse(id).success) throw notFound();
      const t = await templates.get(userId, id);
      if (!t) throw notFound();
      return t;
    },

    /** What a blank diagram of the format starts with: the user's default template, else nothing. */
    async blankSource(userId: string, format: DiagramFormat): Promise<string> {
      return (await templates.getDefault(userId, format))?.source ?? "";
    },

    create: (userId: string, input: CreateTemplateInput): Promise<Template> =>
      guarded(() => templates.create(userId, input)),

    /** Built-ins are never in the user's store, so they come back as not found. */
    async update(userId: string, id: string, input: UpdateTemplateInput): Promise<Template> {
      const t = await guarded(() => templates.update(userId, id, input));
      if (!t) throw notFound();
      return t;
    },

    async delete(userId: string, id: string): Promise<void> {
      if (!(await templates.delete(userId, id))) throw notFound();
    },
  };
}
export type TemplateService = ReturnType<typeof createTemplateService>;
