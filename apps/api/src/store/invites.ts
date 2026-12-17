import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { createDb } from "../db/client";
import { invites } from "../db/schema";

export interface InviteRecord {
  id: string;
  /** The owner who created it. */
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  usedBy: string | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface InviteStore {
  create(invite: { userId: string; tokenHash: string; expiresAt: Date }): Promise<InviteRecord>;
  /** Only the invites this owner created. */
  list(userId: string): Promise<InviteRecord[]>;
  /** Revokes a pending invite of this owner. False when it is missing, someone else's or already closed. */
  revoke(userId: string, id: string, now: Date): Promise<boolean>;
  findByTokenHash(tokenHash: string): Promise<InviteRecord | null>;
  /** Atomically marks a pending (unused, unrevoked, unexpired) invite as used. Null when it is not pending. */
  claim(tokenHash: string, now: Date): Promise<InviteRecord | null>;
  /** Undo a claim when the signup it was for failed. */
  release(id: string): Promise<void>;
  setUsedBy(id: string, userId: string): Promise<void>;
}

export function createPgInviteStore(db: ReturnType<typeof createDb>["db"]): InviteStore {
  const one = async (rows: Promise<InviteRecord[]>) => (await rows)[0] ?? null;
  return {
    async create(invite) {
      const [row] = await db.insert(invites).values(invite).returning();
      if (!row) throw new Error("insert returned no row");
      return row;
    },
    list: (userId) =>
      db.select().from(invites).where(eq(invites.userId, userId)).orderBy(desc(invites.createdAt)),
    async revoke(userId, id, now) {
      const rows = await db
        .update(invites)
        .set({ revokedAt: now })
        .where(
          and(
            eq(invites.id, id),
            eq(invites.userId, userId),
            isNull(invites.usedAt),
            isNull(invites.revokedAt),
          ),
        )
        .returning({ id: invites.id });
      return rows.length > 0;
    },
    findByTokenHash: (tokenHash) =>
      one(db.select().from(invites).where(eq(invites.tokenHash, tokenHash)).limit(1)),
    claim: (tokenHash, now) =>
      one(
        db
          .update(invites)
          .set({ usedAt: now })
          .where(
            and(
              eq(invites.tokenHash, tokenHash),
              isNull(invites.usedAt),
              isNull(invites.revokedAt),
              gt(invites.expiresAt, now),
            ),
          )
          .returning(),
      ),
    async release(id) {
      await db.update(invites).set({ usedAt: null, usedBy: null }).where(eq(invites.id, id));
    },
    async setUsedBy(id, userId) {
      await db.update(invites).set({ usedBy: userId }).where(eq(invites.id, id));
    },
  };
}

/** In-memory store for tests. */
export function createMemoryInviteStore(): InviteStore {
  const rows = new Map<string, InviteRecord>();
  const byHash = (h: string) => [...rows.values()].find((r) => r.tokenHash === h) ?? null;
  const pending = (r: InviteRecord, now: Date) =>
    !r.usedAt && !r.revokedAt && r.expiresAt.getTime() > now.getTime();
  return {
    async create(invite) {
      const r: InviteRecord = {
        id: crypto.randomUUID(),
        ...invite,
        usedAt: null,
        usedBy: null,
        revokedAt: null,
        createdAt: new Date(),
      };
      rows.set(r.id, r);
      return r;
    },
    async list(userId) {
      return [...rows.values()].filter((r) => r.userId === userId).reverse();
    },
    async revoke(userId, id, now) {
      const r = rows.get(id);
      if (!r || r.userId !== userId || r.usedAt || r.revokedAt) return false;
      r.revokedAt = now;
      return true;
    },
    async findByTokenHash(h) {
      return byHash(h);
    },
    async claim(h, now) {
      const r = byHash(h);
      if (!r || !pending(r, now)) return null;
      r.usedAt = now;
      return { ...r };
    },
    async release(id) {
      const r = rows.get(id);
      if (r) {
        r.usedAt = null;
        r.usedBy = null;
      }
    },
    async setUsedBy(id, userId) {
      const r = rows.get(id);
      if (r) r.usedBy = userId;
    },
  };
}
