/**
 * Server-side data loaders for the /agent page. One function per tab so a tab
 * only pays for the queries it shows, and the page component stays a thin
 * composition of views.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { reviewFor, type ActionRow } from '@/lib/agent-actions';
import { HISTORY_PAGE_SIZE } from '@/lib/agent-page';
import type { ActionView, TokenView } from '@/lib/agent-types';

const PENDING_LIMIT = 100;

const PENDING_COLS =
  'id, token_id, operation, tier, mode, method, path, params, body, snapshot, summary, status, created_at, expires_at, result_status, result, decision_note, agent_tokens(name)';
const HISTORY_COLS =
  'id, operation, tier, mode, path, params, body, summary, status, created_at, expires_at, result_status, result, decision_note, agent_tokens(name)';

/** Proposals nobody decided in time stop being approvable. */
export async function expireOverdue(db: SupabaseClient): Promise<void> {
  await db.from('agent_actions').update({ status: 'expired' }).eq('status', 'pending').lt('expires_at', new Date().toISOString());
}

export async function countPending(db: SupabaseClient): Promise<number> {
  const { count } = await db.from('agent_actions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  return count ?? 0;
}

/** Oldest first, each with a before/after review and stale-target detection. */
export async function loadPending(db: SupabaseClient): Promise<ActionView[]> {
  const { data } = await db.from('agent_actions').select(PENDING_COLS).eq('status', 'pending').order('created_at', { ascending: true }).limit(PENDING_LIMIT);
  const rows = (data ?? []) as unknown as (ActionRow & { agent_tokens: { name: string } | null })[];
  return Promise.all(
    rows.map(async (row) => {
      const { snapshot: _snapshot, token_id: _token, ...rest } = row;
      void _snapshot;
      void _token;
      return { ...(rest as unknown as ActionView), review: await reviewFor(db, row) };
    })
  );
}

export async function loadHistory(db: SupabaseClient, page: number): Promise<{ rows: ActionView[]; total: number }> {
  const from = (page - 1) * HISTORY_PAGE_SIZE;
  const { data, count } = await db
    .from('agent_actions')
    .select(HISTORY_COLS, { count: 'exact' })
    .neq('status', 'pending')
    .order('created_at', { ascending: false })
    .range(from, from + HISTORY_PAGE_SIZE - 1);
  return { rows: (data ?? []) as unknown as ActionView[], total: count ?? 0 };
}

type GrantRow = { token_id: string; operation: string; mode: 'allow' | 'deny'; daily_limit: number | null };

export async function loadTokens(db: SupabaseClient, now = Date.now()): Promise<TokenView[]> {
  const [{ data: t }, { data: g }, { data: og }] = await Promise.all([
    db.from('agent_tokens').select('id, name, scopes, daily_action_cap, is_active, expires_at, revoked_at, last_used_at, created_at').order('created_at', { ascending: false }),
    db.from('agent_grants').select('token_id, operation, mode, daily_limit'),
    db.from('oauth_grants').select('agent_token_id, client_id'),
  ]);
  const clientOf = new Map(((og ?? []) as { agent_token_id: string; client_id: string }[]).map((r) => [r.agent_token_id, r.client_id]));

  const grants = new Map<string, Record<string, 'allow' | 'deny'>>();
  const limits = new Map<string, Record<string, number>>();
  for (const row of (g ?? []) as GrantRow[]) {
    grants.set(row.token_id, { ...(grants.get(row.token_id) ?? {}), [row.operation]: row.mode });
    if (row.daily_limit != null) limits.set(row.token_id, { ...(limits.get(row.token_id) ?? {}), [row.operation]: row.daily_limit });
  }

  type TokenRow = Omit<TokenView, 'grants' | 'limits' | 'expired' | 'client_id'>;
  return ((t ?? []) as TokenRow[]).map((x) => ({
    ...x,
    client_id: clientOf.get(x.id) ?? null,
    expired: x.expires_at !== null && Date.parse(x.expires_at) <= now,
    grants: grants.get(x.id) ?? {},
    limits: limits.get(x.id) ?? {},
  }));
}
