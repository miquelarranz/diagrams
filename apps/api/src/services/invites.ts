import { createHash, randomBytes } from "node:crypto";
import type { CreatedInvite, Invite, InviteStatus, User } from "@diagrams/shared";
import type { InviteRecord, InviteStore } from "../store/invites";
import type { UserStore } from "../store/users";
import { hashPassword } from "./auth";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export class InviteInvalidError extends Error {
  constructor() {
    super("this invite is expired, used or revoked");
  }
}

export { UsernameTakenError } from "../store/users";

export interface InviteService {
  create(owner: User): Promise<CreatedInvite>;
  list(owner: User): Promise<Invite[]>;
  /** False when the invite is not this owner's or is no longer pending. */
  revoke(owner: User, id: string): Promise<boolean>;
  /** Whether the token can still be accepted (for the acceptance page). */
  check(token: string): Promise<boolean>;
  /** Creates a member from a pending invite and spends it. Throws `InviteInvalidError` or `UsernameTakenError`. */
  accept(token: string, username: string, password: string): Promise<User>;
}

export function createInviteService(options: {
  invites: InviteStore;
  users: UserStore;
  ttlMs: number;
  now?: () => number;
}): InviteService {
  const now = options.now ?? Date.now;
  const status = (r: InviteRecord): InviteStatus =>
    r.usedAt
      ? "used"
      : r.revokedAt
        ? "revoked"
        : r.expiresAt.getTime() <= now()
          ? "expired"
          : "pending";
  const view = (r: InviteRecord): Invite => ({
    id: r.id,
    status: status(r),
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
  });

  return {
    async create(owner) {
      const token = randomBytes(32).toString("base64url");
      const row = await options.invites.create({
        userId: owner.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now() + options.ttlMs),
      });
      return { ...view(row), token };
    },

    async list(owner) {
      return (await options.invites.list(owner.id)).map(view);
    },

    revoke: (owner, id) => options.invites.revoke(owner.id, id, new Date(now())),

    async check(token) {
      const row = await options.invites.findByTokenHash(hashToken(token));
      return row !== null && status(row) === "pending";
    },

    async accept(token, username, password) {
      const claimed = await options.invites.claim(hashToken(token), new Date(now()));
      if (!claimed) throw new InviteInvalidError();
      try {
        const user = await options.users.create({
          username,
          passwordHash: await hashPassword(password),
          role: "member",
        });
        await options.invites.setUsedBy(claimed.id, user.id);
        return { id: user.id, username: user.username, role: user.role };
      } catch (err) {
        // A taken username must not burn the invite.
        await options.invites.release(claimed.id);
        throw err;
      }
    },
  };
}
