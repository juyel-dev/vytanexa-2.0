import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { randomToken, sha256Hex, type OAuthScope } from './oauth-core.ts';
import type { AuthRequestRow, ClientRow, CodeRow, GrantRow, OAuthStore } from './oauth-service.ts';
import { expiredConnectionTokenIds, type GrantTokenRow } from './oauth-retention.ts';

const iso = (d: Date) => d.toISOString();
const db = () => createServiceRoleClient() as unknown as SupabaseClient;

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error || res.data === null) throw new Error(`oauth store: ${what}: ${res.error?.message ?? 'no data'}`);
  return res.data;
}

/**
 * Supabase implementation. Single-use semantics (auth request, code, refresh token) are
 * conditional UPDATE … RETURNING statements, so concurrent redemptions have exactly one winner.
 */
export function supabaseOAuthStore(): OAuthStore {
  return {
    async createClient(c: ClientRow) {
      const { error } = await db().from('oauth_clients').insert({ client_id: c.clientId, client_name: c.clientName, redirect_uris: c.redirectUris });
      if (error) throw new Error(`oauth store: createClient: ${error.message}`);
    },
    async getClient(clientId) {
      const { data } = await db().from('oauth_clients').select('client_id, client_name, redirect_uris').eq('client_id', clientId).maybeSingle();
      if (!data) return null;
      const r = data as { client_id: string; client_name: string; redirect_uris: string[] };
      return { clientId: r.client_id, clientName: r.client_name, redirectUris: r.redirect_uris };
    },
    async countClientsSince(since) {
      const { count } = await db().from('oauth_clients').select('client_id', { count: 'exact', head: true }).gte('created_at', iso(since));
      return count ?? 0;
    },

    async createAuthRequest(r: AuthRequestRow) {
      const { error } = await db().from('oauth_auth_requests').insert({
        id: r.id, client_id: r.clientId, redirect_uri: r.redirectUri, scopes: r.scopes, state: r.state,
        code_challenge: r.codeChallenge, resource: r.resource, nonce: r.nonce, expires_at: iso(r.expiresAt),
      });
      if (error) throw new Error(`oauth store: createAuthRequest: ${error.message}`);
    },
    async getAuthRequest(id) {
      const { data } = await db().from('oauth_auth_requests').select('*').eq('id', id).maybeSingle();
      if (!data) return null;
      const r = data as Record<string, string | string[] | null>;
      return {
        id: r.id as string, clientId: r.client_id as string, redirectUri: r.redirect_uri as string,
        scopes: r.scopes as OAuthScope[], state: (r.state as string | null) ?? null,
        codeChallenge: r.code_challenge as string, resource: r.resource as string, nonce: r.nonce as string,
        expiresAt: new Date(r.expires_at as string), consumedAt: r.consumed_at ? new Date(r.consumed_at as string) : null,
      };
    },
    async consumeAuthRequest(id, now) {
      const { data } = await db().from('oauth_auth_requests').update({ consumed_at: iso(now) })
        .eq('id', id).is('consumed_at', null).gt('expires_at', iso(now)).select('id');
      return (data?.length ?? 0) === 1;
    },

    async createGrant(g) {
      const client = db();
      // The agent token never has a usable secret: its hash is of a value nobody holds.
      const agent = must(
        await client.from('agent_tokens').insert({
          name: `OAuth: ${g.clientName}`.slice(0, 80), token_hash: sha256Hex(randomToken('oauth-placeholder:')),
          scopes: g.scopes, daily_action_cap: g.dailyCap, created_by: g.adminId, expires_at: iso(g.expiresAt),
        }).select('id').single(),
        'create agent token'
      ) as { id: string };
      const grant = await client.from('oauth_grants').insert({
        client_id: g.clientId, agent_token_id: agent.id, created_by: g.adminId, scopes: g.scopes, resource: g.resource,
      }).select('id').single();
      if (grant.error || !grant.data) {
        await client.from('agent_tokens').delete().eq('id', agent.id);
        throw new Error(`oauth store: create grant: ${grant.error?.message}`);
      }
      return { grantId: (grant.data as { id: string }).id, agentTokenId: agent.id };
    },
    async getGrant(grantId) {
      const { data } = await db().from('oauth_grants')
        .select('id, client_id, agent_token_id, resource, scopes, agent_tokens(is_active, revoked_at, expires_at)')
        .eq('id', grantId).maybeSingle();
      if (!data) return null;
      const r = data as unknown as {
        id: string; client_id: string; agent_token_id: string; resource: string; scopes: OAuthScope[];
        agent_tokens: { is_active: boolean; revoked_at: string | null; expires_at: string | null } | null;
      };
      const t = r.agent_tokens;
      const active = !!t && t.is_active && !t.revoked_at && (!t.expires_at || new Date(t.expires_at) > new Date());
      const row: GrantRow = { id: r.id, clientId: r.client_id, agentTokenId: r.agent_token_id, resource: r.resource, scopes: r.scopes, active };
      return row;
    },
    async revokeGrant(grantId) {
      const client = db();
      const now = iso(new Date());
      const { data } = await client.from('oauth_grants').select('agent_token_id').eq('id', grantId).maybeSingle();
      const agentTokenId = (data as { agent_token_id: string } | null)?.agent_token_id;
      if (agentTokenId) {
        await client.from('agent_tokens').update({ is_active: false, revoked_at: now }).eq('id', agentTokenId).is('revoked_at', null);
        // Same rule as revoking a token in Agent Access: its pending proposals must not stay approvable.
        await client.from('agent_actions').update({ status: 'cancelled' }).eq('token_id', agentTokenId).eq('status', 'pending');
      }
      await client.from('oauth_tokens').update({ revoked_at: now }).eq('grant_id', grantId).is('revoked_at', null);
    },

    async insertCode(c: CodeRow) {
      const { error } = await db().from('oauth_codes').insert({
        code_hash: c.codeHash, grant_id: c.grantId, client_id: c.clientId, redirect_uri: c.redirectUri,
        code_challenge: c.codeChallenge, resource: c.resource, expires_at: iso(c.expiresAt),
      });
      if (error) throw new Error(`oauth store: insertCode: ${error.message}`);
    },
    async consumeCode(codeHash, now) {
      const client = db();
      const won = await client.from('oauth_codes').update({ used_at: iso(now) }).eq('code_hash', codeHash).is('used_at', null).select('*');
      const row = (won.data as Record<string, string>[] | null)?.[0];
      if (row) {
        return {
          status: 'ok' as const,
          code: {
            codeHash, grantId: row.grant_id!, clientId: row.client_id!, redirectUri: row.redirect_uri!,
            codeChallenge: row.code_challenge!, resource: row.resource!, expiresAt: new Date(row.expires_at!), usedAt: now,
          },
        };
      }
      const seen = await client.from('oauth_codes').select('grant_id').eq('code_hash', codeHash).maybeSingle();
      return seen.data ? { status: 'used' as const, grantId: (seen.data as { grant_id: string }).grant_id } : { status: 'none' as const };
    },

    async insertToken(t) {
      const { error } = await db().from('oauth_tokens').insert({ token_hash: t.tokenHash, kind: t.kind, grant_id: t.grantId, expires_at: iso(t.expiresAt) });
      if (error) throw new Error(`oauth store: insertToken: ${error.message}`);
    },
    async consumeRefresh(tokenHash, now) {
      const client = db();
      const won = await client.from('oauth_tokens').update({ used_at: iso(now) })
        .eq('token_hash', tokenHash).eq('kind', 'refresh').is('used_at', null).is('revoked_at', null).gt('expires_at', iso(now))
        .select('grant_id');
      const row = (won.data as { grant_id: string }[] | null)?.[0];
      if (row) return { status: 'ok' as const, grantId: row.grant_id };
      const seen = await client.from('oauth_tokens').select('grant_id, used_at, revoked_at').eq('token_hash', tokenHash).eq('kind', 'refresh').maybeSingle();
      const s = seen.data as { grant_id: string; used_at: string | null; revoked_at: string | null } | null;
      return s && s.used_at && !s.revoked_at ? { status: 'reused' as const, grantId: s.grant_id } : { status: 'none' as const };
    },
    async getAccess(tokenHash) {
      const { data } = await db().from('oauth_tokens').select('grant_id, expires_at, revoked_at').eq('token_hash', tokenHash).eq('kind', 'access').maybeSingle();
      if (!data) return null;
      const r = data as { grant_id: string; expires_at: string; revoked_at: string | null };
      return { grantId: r.grant_id, expiresAt: new Date(r.expires_at), revoked: !!r.revoked_at };
    },
    async getTokenGrantId(tokenHash) {
      const { data } = await db().from('oauth_tokens').select('grant_id').eq('token_hash', tokenHash).maybeSingle();
      return (data as { grant_id: string } | null)?.grant_id ?? null;
    },
  };
}

/** Housekeeping for the daily cron: drop dead protocol state so open registration can't grow the DB forever. */
export async function purgeOAuth(client: SupabaseClient, now = new Date()): Promise<{ requests: number; codes: number; tokens: number; clients: number; connections: number }> {
  const ago = (days: number) => iso(new Date(now.getTime() - days * 86_400_000));
  const del = async (table: string, col: string, before: string) => {
    const { data } = await client.from(table).delete().lt(col, before).select('*');
    return (data as unknown[] | null)?.length ?? 0;
  };
  const requests = await del('oauth_auth_requests', 'expires_at', ago(1));
  const codes = await del('oauth_codes', 'expires_at', ago(1));
  const tokens = await del('oauth_tokens', 'expires_at', ago(7));
  // Registered but never used for a grant, and old: DCR junk.
  const { data: stale } = await client.from('oauth_clients').select('client_id, oauth_grants(id)').lt('created_at', ago(7));
  const orphan = ((stale ?? []) as { client_id: string; oauth_grants: unknown[] }[]).filter((c) => c.oauth_grants.length === 0).map((c) => c.client_id);
  if (orphan.length) await client.from('oauth_clients').delete().in('client_id', orphan);
  // Ended connections (revoked/expired > 90 days): delete the agent token (cascades grants/usage/suggestions).
  // Tokens that have recorded actions are kept; audit_logs are never touched (FK is SET NULL).
  let connections = 0;
  const { data: grants } = await client.from('oauth_grants').select('agent_token_id, agent_tokens(revoked_at, expires_at)');
  const rows = (grants ?? []) as GrantTokenRow[];
  const candidates = expiredConnectionTokenIds(rows, new Set(), now);
  if (candidates.length) {
    const { data: acted } = await client.from('agent_actions').select('token_id').in('token_id', candidates);
    const withActions = new Set(((acted ?? []) as { token_id: string }[]).map((a) => a.token_id));
    const ids = candidates.filter((id) => !withActions.has(id));
    if (ids.length) {
      const { data: gone } = await client.from('agent_tokens').delete().in('id', ids).select('id');
      connections = (gone as unknown[] | null)?.length ?? 0;
    }
  }
  return { requests, codes, tokens, clients: orphan.length, connections };
}
