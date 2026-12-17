import type { ShareLink } from "@diagrams/shared";

/**
 * Persistence for share links. Owner-facing methods take the signed-in user's id and only see that
 * user's links. `find` is the one public lookup: it resolves a token to its owner and diagram.
 * The service checks that the diagram belongs to the user before calling `insert`.
 */
export interface ShareStore {
  insert(userId: string, diagramId: string, token: string): Promise<ShareLink>;
  /** Newest first. */
  list(userId: string, diagramId: string): Promise<ShareLink[]>;
  /** False when no such link exists for that user and diagram. */
  revoke(userId: string, diagramId: string, token: string): Promise<boolean>;
  /** All of the user's links, across diagrams. */
  countByUser(userId: string): Promise<number>;
  find(token: string): Promise<{ userId: string; diagramId: string } | null>;
}
