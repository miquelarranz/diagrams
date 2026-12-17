import { randomBytes } from "node:crypto";
import type { Diagram, ShareLink } from "@diagrams/shared";
import { assertBelowCap, type Limits } from "../limits";
import type { LibraryStore } from "../store/library";
import type { ShareStore } from "../store/shares";
import type { ThemeService } from "./themes";

/** 256 random bits, URL-safe. */
export const newShareToken = () => randomBytes(32).toString("base64url");
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,128}$/;

/** Rules for read-only share links. Owner calls are scoped to one user; `resolve` is public. */
export function createShareService(deps: {
  shares: ShareStore;
  library: LibraryStore;
  themes?: ThemeService;
  newToken?: () => string;
  limits?: Limits;
}) {
  const newToken = deps.newToken ?? newShareToken;
  const owns = async (userId: string, diagramId: string) =>
    (await deps.library.getDiagram(userId, diagramId)) !== null;

  const lookup = async (token: string) => {
    if (!TOKEN_SHAPE.test(token)) return null;
    const link = await deps.shares.find(token);
    if (!link) return null;
    const diagram = await deps.library.getDiagram(link.userId, link.diagramId);
    return diagram ? { diagram, userId: link.userId } : null;
  };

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
      return (await lookup(token))?.diagram ?? null;
    },

    /** Like `resolve`, plus the owner's theme preamble for rendering (its own, else the default). */
    async resolveForRender(token: string): Promise<{ diagram: Diagram; preamble?: string } | null> {
      const found = await lookup(token);
      if (!found) return null;
      const { diagram, userId } = found;
      if (!deps.themes) return { diagram };
      // A missing theme falls back to no styling rather than failing a public image.
      const preamble = await deps.themes.preambleFor(userId, diagram.format, diagram.themeId);
      return { diagram, preamble: preamble ?? "" };
    },
  };
}
export type ShareService = ReturnType<typeof createShareService>;
