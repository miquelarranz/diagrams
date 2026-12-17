import type {
  AuthCodeRecord,
  Grant,
  OAuthClient,
  OAuthStore,
  RefreshOutcome,
  TokenPairRecord,
} from "./oauth-store";

interface TokenRow extends TokenPairRecord {
  refreshUsed: boolean;
  revoked: boolean;
  createdAt: Date;
}

/** In-memory OAuth store for tests.  */
export class MemoryOAuthStore implements OAuthStore {
  private clients = new Map<string, OAuthClient>();
  private codes = new Map<string, { code: AuthCodeRecord; used: boolean }>();
  private tokens: TokenRow[] = [];
  async createClient(client: OAuthClient): Promise<void> {
    this.clients.set(client.id, { ...client, redirectUris: [...client.redirectUris] });
  }

  async findClient(id: string): Promise<OAuthClient | null> {
    return this.clients.get(id) ?? null;
  }

  async createCode(codeHash: string, code: AuthCodeRecord): Promise<void> {
    this.codes.set(codeHash, { code, used: false });
  }

  async consumeCode(codeHash: string) {
    const entry = this.codes.get(codeHash);
    if (!entry) return null;
    const replay = entry.used;
    entry.used = true;
    return { code: entry.code, replay };
  }

  async createTokens(pair: TokenPairRecord): Promise<void> {
    this.tokens.push({ ...pair, refreshUsed: false, revoked: false, createdAt: new Date() });
  }

  async findAccess(accessHash: string, now: Date) {
    const row = this.tokens.find((t) => t.accessHash === accessHash);
    if (!row || row.revoked || row.accessExpiresAt <= now) return null;
    return { userId: row.userId };
  }

  async takeRefresh(refreshHash: string, clientId: string, now: Date): Promise<RefreshOutcome> {
    const row = this.tokens.find((t) => t.refreshHash === refreshHash);
    if (!row || row.clientId !== clientId) return { status: "invalid" };
    if (row.refreshUsed) return { status: "reused", grantId: row.grantId };
    if (row.revoked || row.refreshExpiresAt <= now) return { status: "invalid" };
    row.refreshUsed = true;
    return { status: "ok", grantId: row.grantId, userId: row.userId };
  }

  async revokeGrant(grantId: string): Promise<void> {
    for (const t of this.tokens) if (t.grantId === grantId) t.revoked = true;
  }

  async listGrants(userId: string, now: Date): Promise<Grant[]> {
    return this.tokens
      .filter(
        (t) => t.userId === userId && !t.revoked && !t.refreshUsed && t.refreshExpiresAt > now,
      )
      .reverse()
      .map((t) => ({
        id: t.grantId,
        clientName: this.clients.get(t.clientId)?.name ?? "Unknown client",
        issuedAt: t.createdAt.toISOString(),
      }));
  }

  async revokeUserGrant(userId: string, grantId: string): Promise<boolean> {
    const rows = this.tokens.filter((t) => t.grantId === grantId && t.userId === userId);
    if (rows.length === 0) return false;
    for (const t of rows) t.revoked = true;
    return true;
  }
}
