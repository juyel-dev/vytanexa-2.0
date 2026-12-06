/**
 * Approval-gated agent actions: propose → (grant) → approve → execute.
 *
 * State machine (agent_actions.status):
 *   pending ──approve──▶ executing ──▶ executed | failed
 *      ├────decline────▶ declined
 *      ├────cancel─────▶ cancelled      (by the proposing token)
 *      └────time───────▶ expired        (24h)
 *   mode 'allow' skips `pending`: the row is inserted as `executing`.
 *
 * Guarantees enforced here (not in prompts):
 *   - only operations in the registry exist; params/body are validated at
 *     proposal time AND again by the real route handler at execution time;
 *   - the stored request is never updated, so what a human approves is exactly
 *     what runs (request_hash + immutable body);
 *   - approval/decline is claimed atomically (`status='pending'` guard), so an
 *     action can run at most once;
 *   - the approver's role must satisfy the operation's minApproverRole;
 *   - 'allow' runs under the token OWNER's (created_by) live admin account and
 *     is charged to the daily quota; critical operations are never auto-allowed.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hashRequest, stableStringify, validateBodyShape, effectiveMode, resolvePath } from '@/lib/agent-policy';
import { OPERATION_TARGETS, buildReview, inventoryDiff, isMissing, proposalRefusal, takeSnapshot, type Review, type Snapshot } from '@/lib/agent-review';
import { limitReached, utcDayStart } from '@/lib/agent-presets';
import { notifyPending } from '@/lib/notify';
import { runAsAgent } from '@/lib/agent-context';
import { consumeAgentQuota, type AgentContext } from '@/lib/agent-auth';
import {
  OPERATIONS,
  getOperation,
  type GrantMode,
  type Operation,
} from '@/lib/agent-operations';
import type { AdminSession, AppRole } from '@/lib/supabase/auth-verify';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PENDING_PER_TOKEN = 50;
const ACTION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RESULT_CHARS = 20_000;
const ROLE_RANK: Record<AppRole, number> = { editor: 0, moderator: 1, admin: 2, super_admin: 3 };

export type ActionRow = {
  id: string;
  token_id: string;
  operation: string;
  tier: 'standard' | 'high' | 'critical';
  mode: 'approve' | 'allow';
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  params: { id?: string };
  body: unknown;
  request_hash: string;
  /** Target state at proposal time (admin-only; never sent to agents). */
  snapshot: Snapshot | null;
  summary: string | null;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  executed_at: string | null;
  result_status: number | null;
  result: unknown;
  expires_at: string;
  created_at: string;
};

export type ProposeInput = {
  operation: string;
  id?: string;
  body?: unknown;
  summary?: string;
};

export type ProposeResult =
  | { ok: true; status: 'executed' | 'failed' | 'pending_approval'; action: ActionRow; reused?: boolean }
  | { ok: false; httpStatus: number; error: string; detail?: unknown };

export { stableStringify };

export async function loadGrants(db: SupabaseClient, tokenId: string): Promise<Map<string, GrantMode>> {
  const { data } = await db.from('agent_grants').select('operation, mode').eq('token_id', tokenId);
  return new Map(((data ?? []) as { operation: string; mode: GrantMode }[]).map((g) => [g.operation, g.mode]));
}

async function loadAdminSession(db: SupabaseClient, adminId: string): Promise<AdminSession | null> {
  const { data } = await db
    .from('admin_users')
    .select('id, name, role, permissions, is_active')
    .eq('id', adminId)
    .eq('is_active', true)
    .maybeSingle();
  const row = data as { id: string; name: string; role: AppRole; permissions: Record<string, unknown> | null } | null;
  if (!row) return null;
  return { id: row.id, name: row.name, role: row.role, permissions: row.permissions ?? {}, isActive: true };
}

async function expireStale(db: SupabaseClient): Promise<void> {
  await db
    .from('agent_actions')
    .update({ status: 'expired' })
    .eq('status', 'pending')
    .lt('expires_at', new Date().toISOString());
  // An action claimed for execution but never finalised (the function died mid-run)
  // would stay `executing` forever; after a generous window it is recorded as failed.
  await db
    .from('agent_actions')
    .update({ status: 'failed', executed_at: new Date().toISOString(), result_status: 500, result: { error: 'executor_died' } as never })
    .eq('status', 'executing')
    .lt('decided_at', new Date(Date.now() - 5 * 60_000).toISOString());
}

/** Agent entry point: validate, apply the grant, then queue or run. */
export async function proposeAction(agent: AgentContext, input: ProposeInput): Promise<ProposeResult> {
  const operation = getOperation(input.operation);
  if (!operation) return { ok: false, httpStatus: 404, error: 'unknown_operation' };

  const grants = await loadGrants(agent.db, agent.tokenId);
  let mode = effectiveMode(operation, grants.get(operation.id));
  if (mode === 'deny') return { ok: false, httpStatus: 403, error: 'operation_denied' };

  if (operation.requiresId && !(input.id && UUID.test(input.id))) {
    return { ok: false, httpStatus: 400, error: 'id_required', detail: 'Provide the target id (uuid).' };
  }
  if (!operation.requiresId && input.id) {
    return { ok: false, httpStatus: 400, error: 'id_not_allowed' };
  }

  const shapeError = validateBodyShape(operation, input.body);
  if (shapeError) return { ok: false, httpStatus: 400, error: 'invalid_body', detail: shapeError };

  if (operation.schema) {
    const parsed = operation.schema.safeParse(input.body);
    if (!parsed.success) {
      return { ok: false, httpStatus: 400, error: 'invalid_body', detail: parsed.error.issues.slice(0, 10) };
    }
  }

  const body = operation.method === 'DELETE' ? null : (input.body ?? null);
  const requestHash = hashRequest(operation.id, input.id, body);
  const summary = input.summary?.trim().slice(0, 500) || null;

  await expireStale(agent.db);

  // Same request already waiting → idempotent.
  const { data: existing } = await agent.db
    .from('agent_actions')
    .select('*')
    .eq('token_id', agent.tokenId)
    .eq('request_hash', requestHash)
    .eq('status', 'pending')
    .maybeSingle();
  if (existing) return { ok: true, status: 'pending_approval', action: existing as ActionRow, reused: true };

  const { count } = await agent.db
    .from('agent_actions')
    .select('id', { count: 'exact', head: true })
    .eq('token_id', agent.tokenId)
    .eq('status', 'pending');
  if ((count ?? 0) >= MAX_PENDING_PER_TOKEN) {
    return { ok: false, httpStatus: 429, error: 'too_many_pending', detail: `Max ${MAX_PENDING_PER_TOKEN} pending actions per token.` };
  }

  // `allow` may carry a daily ceiling; beyond it the action waits for a human.
  if (mode === 'allow') {
    const { data: g } = await agent.db
      .from('agent_grants').select('daily_limit').eq('token_id', agent.tokenId).eq('operation', operation.id).maybeSingle();
    const limit = (g as { daily_limit: number | null } | null)?.daily_limit ?? null;
    if (limit != null) {
      const { count: used } = await agent.db
        .from('agent_actions').select('id', { count: 'exact', head: true })
        .eq('token_id', agent.tokenId).eq('operation', operation.id).eq('mode', 'allow')
        .gte('created_at', utcDayStart());
      if (limitReached(limit, used ?? 0)) mode = 'approve';
    }
  }

  // Remember what the target looks like now (approvals diff against this). Done before any quota is
  // consumed so a refused proposal costs nothing.
  let snapshot: Snapshot | null = null;
  const target = OPERATION_TARGETS[operation.id];
  if (target && input.id) {
    const { data: current } = await agent.db.from(target.table).select('*').eq('id', input.id).maybeSingle();
    if (!current || isMissing(target.table, current as Record<string, unknown>)) {
      return { ok: false, httpStatus: 404, error: 'target_not_found', detail: `${operation.id}: no such record (or it was deleted).` };
    }
    const refusal = proposalRefusal(operation.id, current as Record<string, unknown>, body);
    if (refusal) return { ok: false, httpStatus: 409, error: 'precondition_failed', detail: refusal };
    snapshot = takeSnapshot(current as Record<string, unknown>, body, target.entity);
  }

  let ownerSession: AdminSession | null = null;
  if (mode === 'allow') {
    const { data: token } = await agent.db.from('agent_tokens').select('created_by').eq('id', agent.tokenId).maybeSingle();
    const ownerId = (token as { created_by: string | null } | null)?.created_by;
    ownerSession = ownerId ? await loadAdminSession(agent.db, ownerId) : null;
    if (!ownerSession) {
      return { ok: false, httpStatus: 409, error: 'token_has_no_active_owner', detail: 'Auto-allow needs the token owner to be an active admin. Use approve mode.' };
    }
    if (ROLE_RANK[ownerSession.role] < ROLE_RANK[operation.minApproverRole]) {
      return { ok: false, httpStatus: 403, error: 'owner_role_too_low' };
    }
    if (!(await consumeAgentQuota(agent, 1))) {
      return { ok: false, httpStatus: 429, error: 'daily_cap_reached' };
    }
  }

  const now = new Date();
  const insert = {
    token_id: agent.tokenId,
    operation: operation.id,
    tier: operation.tier,
    mode: mode as 'approve' | 'allow',
    method: operation.method,
    path: resolvePath(operation, input.id),
    params: input.id ? { id: input.id } : {},
    body,
    request_hash: requestHash,
    snapshot: snapshot as never,
    summary,
    status: mode === 'allow' ? 'executing' : 'pending',
    decided_by: ownerSession?.id ?? null,
    decided_at: mode === 'allow' ? now.toISOString() : null,
    expires_at: new Date(now.getTime() + ACTION_TTL_MS).toISOString(),
  };
  const { data: created, error } = await agent.db.from('agent_actions').insert(insert).select('*').single();
  if (error || !created) {
    // unique(token, hash) race → treat as the idempotent case
    if (error?.code === '23505') {
      const { data: dup } = await agent.db
        .from('agent_actions').select('*').eq('token_id', agent.tokenId).eq('request_hash', requestHash).eq('status', 'pending').maybeSingle();
      if (dup) return { ok: true, status: 'pending_approval', action: dup as ActionRow, reused: true };
    }
    return { ok: false, httpStatus: 500, error: 'queue_failed' };
  }

  if (mode === 'approve') {
    await announcePending(agent, created as ActionRow);
    return { ok: true, status: 'pending_approval', action: created as ActionRow };
  }

  const finished = await runAction(agent.db, created as ActionRow, ownerSession!);
  return { ok: true, status: finished.status === 'executed' ? 'executed' : 'failed', action: finished };
}

/** Best-effort heads-up to the admin (never fails the proposal). */
async function announcePending(agent: AgentContext, row: ActionRow): Promise<void> {
  try {
    const [{ data: tok }, { count }] = await Promise.all([
      agent.db.from('agent_tokens').select('name').eq('id', agent.tokenId).maybeSingle(),
      agent.db.from('agent_actions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    await notifyPending({
      agentName: (tok as { name: string } | null)?.name ?? 'agent',
      operation: row.operation,
      tier: row.tier,
      summary: row.summary,
      pendingCount: count ?? 1,
    });
  } catch {
    /* notifications are optional */
  }
}

type HandlerResult = { status: number; body: unknown };

function truncate(value: unknown): unknown {
  const text = JSON.stringify(value) ?? 'null';
  if (text.length <= MAX_RESULT_CHARS) return value;
  return { truncated: true, preview: text.slice(0, MAX_RESULT_CHARS) };
}

async function invokeHandler(operation: Operation, row: ActionRow, session: AdminSession): Promise<HandlerResult> {
  const request = new Request(`http://agent.internal/api/admin${row.path}`, {
    method: row.method,
    headers: { 'content-type': 'application/json', 'user-agent': 'vytanexa-agent-executor' },
    body: row.method === 'DELETE' || row.body == null ? undefined : JSON.stringify(row.body),
  });

  try {
    // Loading the route module can itself throw (bad import, missing dependency);
    // it must be inside the try so the action is recorded as failed, not left `executing`.
    const mod = await operation.load();
    const handler = mod[row.method] as ((req: Request, ctx: { params: { id: string } }) => Promise<Response>) | undefined;
    if (typeof handler !== 'function') return { status: 501, body: { error: 'handler_missing' } };
    const response = await runAsAgent({ session, tokenId: row.token_id, actionId: row.id }, () =>
      handler(request, { params: { id: row.params.id ?? '' } })
    );
    const text = await response.text();
    let body: unknown;
    try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
    return { status: response.status, body };
  } catch (e) {
    const digest = (e as { digest?: string } | null)?.digest;
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) {
      return { status: 403, body: { error: 'access_denied' } };
    }
    console.error('[agent-action] handler threw:', e);
    return { status: 500, body: { error: 'handler_threw' } };
  }
}

/** Runs a claimed (`executing`) action and records the outcome. */
export async function runAction(db: SupabaseClient, row: ActionRow, session: AdminSession): Promise<ActionRow> {
  const operation = getOperation(row.operation);
  const outcome: HandlerResult = operation
    ? await invokeHandler(operation, row, session)
    : { status: 410, body: { error: 'operation_removed' } };

  const ok = outcome.status >= 200 && outcome.status < 300;
  const { data } = await db
    .from('agent_actions')
    .update({
      status: ok ? 'executed' : 'failed',
      executed_at: new Date().toISOString(),
      result_status: outcome.status,
      result: truncate(outcome.body) as never,
    })
    .eq('id', row.id)
    .select('*')
    .single();
  return (data as ActionRow) ?? { ...row, status: ok ? 'executed' : 'failed' };
}

/** Review for the approver: diff + stale detection against the live target. */
export async function reviewFor(db: SupabaseClient, row: ActionRow): Promise<Review> {
  const target = OPERATION_TARGETS[row.operation];
  let current: Record<string, unknown> | null = null;
  if (target && row.params.id) {
    const { data } = await db.from(target.table).select('*').eq('id', row.params.id).maybeSingle();
    current = (data as Record<string, unknown> | null) ?? null;
  }
  if (row.operation === 'blood_inventory.update') {
    const hospitalId = (row.body as { hospital_id?: unknown } | null)?.hospital_id;
    if (typeof hospitalId === 'string' && UUID.test(hospitalId)) {
      const [{ data: stock }, { data: hospital }] = await Promise.all([
        db.from('blood_bank_inventory').select('blood_group, stock_level').eq('hospital_id', hospitalId),
        db.from('hospitals').select('name_translations, slug').eq('id', hospitalId).maybeSingle(),
      ]);
      const names = (hospital as { name_translations?: { en?: string; bn?: string } | null; slug?: string } | null) ?? null;
      return {
        label: names?.name_translations?.en || names?.name_translations?.bn || names?.slug || null,
        diff: inventoryDiff((stock as { blood_group: string; stock_level: string }[] | null) ?? [], row.body),
        kind: 'update',
        stale: false,
        stale_keys: [],
        target_missing: !hospital,
      };
    }
  }
  return buildReview({
    operation: row.operation,
    method: row.method,
    body: row.body,
    hasTarget: Boolean(target && row.params.id),
    snapshot: row.snapshot,
    current,
  });
}

export type DecideResult =
  | { ok: true; action: ActionRow }
  | { ok: false; httpStatus: number; error: string };

/** Human entry point (cookie-authenticated route): approve or decline. */
export async function decideAction(
  db: SupabaseClient,
  actionId: string,
  decision: 'approve' | 'decline',
  approver: AdminSession,
  note?: string,
  acknowledgeStale = false
): Promise<DecideResult> {
  await expireStale(db);
  const { data: current } = await db.from('agent_actions').select('*').eq('id', actionId).maybeSingle();
  const row = current as ActionRow | null;
  if (!row) return { ok: false, httpStatus: 404, error: 'not_found' };
  if (row.status !== 'pending') return { ok: false, httpStatus: 409, error: `already_${row.status}` };

  // A revoked/expired token's proposals are no longer approvable.
  const { data: tok } = await db
    .from('agent_tokens').select('is_active, revoked_at, expires_at').eq('id', row.token_id).maybeSingle();
  const t = tok as { is_active: boolean; revoked_at: string | null; expires_at: string | null } | null;
  if (!t || !t.is_active || t.revoked_at || (t.expires_at && new Date(t.expires_at).getTime() <= Date.now())) {
    await db.from('agent_actions').update({ status: 'cancelled' }).eq('id', actionId).eq('status', 'pending');
    return { ok: false, httpStatus: 409, error: 'token_no_longer_valid' };
  }

  const operation = getOperation(row.operation);
  const minRole = operation?.minApproverRole ?? 'super_admin';
  if (ROLE_RANK[approver.role] < ROLE_RANK[minRole]) return { ok: false, httpStatus: 403, error: 'approver_role_too_low' };

  const decidedAt = new Date().toISOString();
  const cleanNote = note?.trim().slice(0, 500) || null;

  if (decision === 'decline') {
    const { data } = await db
      .from('agent_actions')
      .update({ status: 'declined', decided_by: approver.id, decided_at: decidedAt, decision_note: cleanNote })
      .eq('id', actionId).eq('status', 'pending')
      .select('*').maybeSingle();
    return data ? { ok: true, action: data as ActionRow } : { ok: false, httpStatus: 409, error: 'already_decided' };
  }

  // The target changed (or vanished) after the agent looked at it: the approver
  // must explicitly accept that, otherwise they would approve a stale diff.
  if (!acknowledgeStale) {
    const review = await reviewFor(db, row);
    if (review.stale) return { ok: false, httpStatus: 409, error: review.target_missing ? 'target_missing' : 'target_changed' };
  }

  // Atomic claim: only one approver wins, and only while not expired.
  const { data: claimed } = await db
    .from('agent_actions')
    .update({ status: 'executing', decided_by: approver.id, decided_at: decidedAt, decision_note: cleanNote })
    .eq('id', actionId).eq('status', 'pending').gt('expires_at', decidedAt)
    .select('*').maybeSingle();
  if (!claimed) return { ok: false, httpStatus: 409, error: 'already_decided_or_expired' };

  const finished = await runAction(db, claimed as ActionRow, approver);
  return { ok: true, action: finished };
}

export async function cancelAction(agent: AgentContext, actionId: string): Promise<DecideResult> {
  const { data } = await agent.db
    .from('agent_actions')
    .update({ status: 'cancelled' })
    .eq('id', actionId).eq('token_id', agent.tokenId).eq('status', 'pending')
    .select('*').maybeSingle();
  return data ? { ok: true, action: data as ActionRow } : { ok: false, httpStatus: 409, error: 'not_pending' };
}

/** Catalog for an agent: each operation with its effective mode for the token. */
export async function catalogFor(db: SupabaseClient, tokenId: string) {
  const grants = await loadGrants(db, tokenId);
  return OPERATIONS.map((o) => ({ operation: o, mode: effectiveMode(o, grants.get(o.id)) }));
}

/** What an agent may see about an action (no internal columns). */
export function publicAction(a: ActionRow) {
  return {
    id: a.id,
    operation: a.operation,
    tier: a.tier,
    mode: a.mode,
    status: a.status,
    summary: a.summary,
    target: a.params.id ?? null,
    decision_note: a.decision_note,
    result_status: a.result_status,
    result: a.status === 'executed' || a.status === 'failed' ? a.result : undefined,
    created_at: a.created_at,
    decided_at: a.decided_at,
    executed_at: a.executed_at,
    expires_at: a.expires_at,
  };
}
