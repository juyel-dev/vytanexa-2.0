import type { AuthRequestRow, ClientRow, CodeRow, GrantRow, OAuthStore } from './oauth-service.ts';

/** In-memory OAuthStore with the same atomic semantics the Supabase store must provide. */
export class MemoryStore implements OAuthStore {
  clients = new Map<string, ClientRow & { createdAt: Date }>();
  requests = new Map<string, AuthRequestRow>();
  grants = new Map<string, GrantRow & { adminId: string; clientName: string; dailyCap: number; expiresAt: Date; revoked: boolean }>();
  codes = new Map<string, CodeRow>();
  tokens = new Map<string, { kind: 'access' | 'refresh'; grantId: string; expiresAt: Date; usedAt: Date | null; revoked: boolean }>();
  clock = () => new Date();

  async createClient(c: ClientRow) { this.clients.set(c.clientId, { ...c, createdAt: this.clock() }); }
  async getClient(id: string) { return this.clients.get(id) ?? null; }
  async countClientsSince(since: Date) { return [...this.clients.values()].filter((c) => c.createdAt >= since).length; }

  async createAuthRequest(r: AuthRequestRow) { this.requests.set(r.id, { ...r }); }
  async getAuthRequest(id: string) { return this.requests.get(id) ?? null; }
  async consumeAuthRequest(id: string, now: Date) {
    const r = this.requests.get(id);
    if (!r || r.consumedAt || r.expiresAt <= now) return false;
    r.consumedAt = now;
    return true;
  }

  async createGrant(g: { clientId: string; clientName: string; adminId: string; scopes: GrantRow['scopes']; resource: string; dailyCap: number; expiresAt: Date }) {
    const id = crypto.randomUUID();
    const agentTokenId = crypto.randomUUID();
    this.grants.set(id, { id, clientId: g.clientId, agentTokenId, resource: g.resource, scopes: g.scopes, active: true,
      adminId: g.adminId, clientName: g.clientName, dailyCap: g.dailyCap, expiresAt: g.expiresAt, revoked: false });
    return { grantId: id, agentTokenId };
  }
  async getGrant(id: string) {
    const g = this.grants.get(id);
    if (!g) return null;
    return { id: g.id, clientId: g.clientId, agentTokenId: g.agentTokenId, resource: g.resource, scopes: g.scopes,
      active: !g.revoked && g.expiresAt > this.clock() };
  }
  async revokeGrant(id: string) {
    const g = this.grants.get(id);
    if (g) g.revoked = true;
    for (const t of this.tokens.values()) if (t.grantId === id) t.revoked = true;
  }

  async insertCode(c: CodeRow) { this.codes.set(c.codeHash, { ...c }); }
  async consumeCode(hash: string, now: Date) {
    const c = this.codes.get(hash);
    if (!c) return { status: 'none' as const };
    if (c.usedAt) return { status: 'used' as const, grantId: c.grantId };
    c.usedAt = now;
    return { status: 'ok' as const, code: { ...c } };
  }

  async insertToken(t: { tokenHash: string; kind: 'access' | 'refresh'; grantId: string; expiresAt: Date }) {
    this.tokens.set(t.tokenHash, { kind: t.kind, grantId: t.grantId, expiresAt: t.expiresAt, usedAt: null, revoked: false });
  }
  async consumeRefresh(hash: string, now: Date) {
    const t = this.tokens.get(hash);
    if (!t || t.kind !== 'refresh' || t.revoked || t.expiresAt <= now) return { status: 'none' as const };
    if (t.usedAt) return { status: 'reused' as const, grantId: t.grantId };
    t.usedAt = now;
    return { status: 'ok' as const, grantId: t.grantId };
  }
  async getAccess(hash: string) {
    const t = this.tokens.get(hash);
    return t && t.kind === 'access' ? { grantId: t.grantId, expiresAt: t.expiresAt, revoked: t.revoked } : null;
  }
  async getTokenGrantId(hash: string) { return this.tokens.get(hash)?.grantId ?? null; }
}
