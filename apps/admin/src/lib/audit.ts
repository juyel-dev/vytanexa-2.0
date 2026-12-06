/**
 * Audit helper — DATABASE-SCHEMA.md § 5.6 "Audit Logs".
 *
 * Every admin write must record an `audit_logs` row capturing the
 * acting admin + before/after diff. This is an application-layer
 * convention (not a DB trigger) because the before/after diff and the
 * acting admin_id are only cleanly available at the request layer.
 *
 * Two actor kinds are recorded:
 *   - human admins     → `writeAudit`      (admin_id set, actor_type 'human')
 *   - automation agents → `writeAgentAudit` (admin_id null, actor_type 'agent',
 *                         agent_token_id set)
 *
 * `server-only`: the acting admin's id and any before/after data must
 * never be assembled in a client bundle.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { currentAgentExecution } from '@/lib/agent-context';
import { redactAudit } from '@/lib/audit-redact';

export type AuditAction = 'create' | 'update' | 'delete' | 'restore' | 'publish';

type AuditOpts = {
  before?: unknown;
  after?: unknown;
  ip?: string;
};

/**
 * Serialises a snapshot for storage. Secrets are always redacted, and personal
 * data of members of the public (lead/donor phones, emails, names…) is masked
 * so the audit log itself never becomes a second copy of it (see audit-redact).
 */
function toJson(value: unknown, entityType: string): unknown {
  return value ? redactAudit(JSON.parse(JSON.stringify(value)), entityType) : null;
}

async function insertAudit(
  // Untyped on purpose: the agent columns (actor_type, agent_token_id) are
  // not in the generated Database types until they are regenerated.
  supabase: SupabaseClient,
  row: Record<string, unknown>
): Promise<boolean> {
  // Fire-and-forget by design: failing to log must never break the
  // actual mutation the admin just performed. Swallowing the error here
  // (rather than leaking it to the UI) keeps audit best-effort.
  try {
    const { error } = await supabase.from('audit_logs').insert(row);
    if (error) {
      console.error('[audit] insert failed:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[audit] insert threw:', e);
    return false;
  }
}

export async function writeAudit(
  supabase: SupabaseClient<Database>,
  adminId: string,
  action: AuditAction,
  entityType: string,
  entityId: string | null,
  opts?: AuditOpts
): Promise<void> {
  // Inside an approved agent action the human who authorised it stays in
  // admin_id, but the row is marked as agent-originated and linked to the
  // action + token so it is distinguishable in the audit log.
  const delegated = currentAgentExecution();
  await insertAudit(supabase as unknown as SupabaseClient, {
    admin_id: adminId,
    ...(delegated
      ? {
          actor_type: 'agent',
          agent_token_id: delegated.tokenId,
          agent_action_id: delegated.actionId,
        }
      : {}),
    action,
    entity_type: entityType,
    entity_id: entityId,
    before_data: toJson(opts?.before, entityType),
    after_data: toJson(opts?.after, entityType),
    ip_address: opts?.ip ?? null,
  });
}

/**
 * Audit row for an action performed by an automation agent (MCP token).
 * `admin_id` stays null; the token id identifies the actor.
 */
export async function writeAgentAudit(
  supabase: SupabaseClient,
  tokenId: string,
  action: AuditAction,
  entityType: string,
  entityId: string | null,
  opts?: AuditOpts
): Promise<boolean> {
  return insertAudit(supabase, {
    admin_id: null,
    actor_type: 'agent',
    agent_token_id: tokenId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    before_data: toJson(opts?.before, entityType),
    after_data: toJson(opts?.after, entityType),
    ip_address: opts?.ip ?? null,
  });
}
