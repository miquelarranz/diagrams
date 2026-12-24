import { randomBytes } from "node:crypto";
import type { Diagram, SharedDiagram, ShareLink } from "@diagrams/shared";
import { assertBelowCap, type Limits } from "../limits";
import type { LibraryStore } from "../store/library";
import type { ShareStore } from "../store/shares";
import type { ThemeService } from "./themes";

/** 256 random bits, URL-safe. */
export const newShareToken = () => randomBytes(32).toString("base64url");
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,128}$/;

/** Rules for read-only share links. Owner calls are scoped to one user; the `resolve*` calls are public. */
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

  /** The owner's theme text: the diagram's own theme, else the default. */
  const themeText = async (userId: string, diagram: Diagram) =>
    // A missing theme falls back to no styling rather than failing a public diagram.
    (await deps.themes?.preambleFor(userId, diagram.format, diagram.themeId)) ?? "";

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
     * or a deleted diagram. This and `resolveForRender` are all a token ever gives access to.
     */
    async resolve(token: string): Promise<SharedDiagram | null> {
      const found = await lookup(token);
      if (!found) return null;
      const { diagram, userId } = found;
      const { format, title, source, style = {} } = diagram;
      if (format !== "mermaid") return { format, title };
      return { format, title, source, theme: await themeText(userId, diagram), style };
    },

    /** The diagram, plus the theme preamble for the server to render it with. */
    async resolveForRender(token: string): Promise<{ diagram: Diagram; preamble?: string } | null> {
      const found = await lookup(token);
      if (!found) return null;
      const { diagram, userId } = found;
      if (!deps.themes) return { diagram };
      return { diagram, preamble: await themeText(userId, diagram) };
    },
  };
}
export type ShareService = ReturnType<typeof createShareService>;
