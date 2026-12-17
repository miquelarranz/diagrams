import { randomBytes } from "node:crypto";
import type { Diagram, ShareLink } from "@diagrams/shared";
import { assertBelowCap, type Limits } from "../limits";
import type { LibraryStore } from "../store/library";
import type { ShareStore } from "../store/shares";

/** 256 random bits, URL-safe. */
export const newShareToken = () => randomBytes(32).toString("base64url");
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,128}$/;

/** Rules for read-only share links. Owner calls are scoped to one user; `resolve` is public. */
export function createShareService(deps: {
  shares: ShareStore;
  library: LibraryStore;
  newToken?: () => string;
  limits?: Limits;
}) {
  const newToken = deps.newToken ?? newShareToken;
  const owns = async (userId: string, diagramId: string) =>
    (await deps.library.getDiagram(userId, diagramId)) !== null;

  return {
    /** Null when the diagram is missing or not the user's. */
    async create(userId: string, diagramId: string): Promise<ShareLink | null> {
      if (!(await owns(userId, diagramId))) return null;
      if (deps.limits) {
        assertBelowCap(deps.limits, "maxActiveShareLinks", await deps.shares.countByUser(userId));
      }
      return deps.shares.insert(userId, diagramId, newToken());
    },

    async list(userId: string, diagramId: string): Promise<ShareLink[] | null> {
      if (!(await owns(userId, diagramId))) return null;
      return deps.shares.list(userId, diagramId);
    },

    /** False when the diagram or the link is missing, or not the user's. */
    revoke(userId: string, diagramId: string, token: string): Promise<boolean> {
      return deps.shares.revoke(userId, diagramId, token);
    },

    /**
     * The shared diagram as it is now (later edits show), or null for an unknown or revoked token
     * or a deleted diagram. This is the only data a token ever gives access to.
     */
    async resolve(token: string): Promise<Diagram | null> {
      if (!TOKEN_SHAPE.test(token)) return null;
      const link = await deps.shares.find(token);
      if (!link) return null;
      return deps.library.getDiagram(link.userId, link.diagramId);
    },
  };
}
export type ShareService = ReturnType<typeof createShareService>;
