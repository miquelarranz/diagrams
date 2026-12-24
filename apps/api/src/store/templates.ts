import type {
  CreateTemplateInput,
  DiagramFormat,
  Template,
  UpdateTemplateInput,
} from "@diagrams/shared";

/** A template with that name (ignoring case and surrounding spaces) already exists for the user. */
export class DuplicateTemplateNameError extends Error {
  constructor(name: string) {
    super(`A template named "${name}" already exists`);
    this.name = "DuplicateTemplateNameError";
  }
}

/**
 * Persistence for a user's templates. Every method takes the signed-in user's id and only sees
 * that user's rows. Names are unique per user, case-insensitively after trimming: `create` and
 * `update` throw `DuplicateTemplateNameError` on a clash. A user has at most one default per
 * format: making one the default unsets the others of its format. Implementations must pass
 * `templateStoreContract`.
 */
export interface TemplateStore {
  list(userId: string): Promise<Template[]>;
  get(userId: string, id: string): Promise<Template | null>;
  getDefault(userId: string, format: DiagramFormat): Promise<Template | null>;
  create(userId: string, input: CreateTemplateInput): Promise<Template>;
  update(userId: string, id: string, input: UpdateTemplateInput): Promise<Template | null>;
  delete(userId: string, id: string): Promise<boolean>;
}
