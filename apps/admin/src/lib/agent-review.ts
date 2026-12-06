/**
 * Pure helpers for the approval "review": what is the action about to change,
 * and has the target changed since the agent proposed it?
 *
 * No I/O and no `server-only` so it is unit-testable. The server glue lives in
 * agent-actions.ts (snapshot at proposal time, review at decision time).
 */
import { redactAudit } from './audit-redact.ts';
import { stableStringify } from './agent-policy.ts';

/** operation id -> table the :id target lives in, and the audit entity (for PII masking). */
export const OPERATION_TARGETS: Readonly<Record<string, { table: string; entity: string }>> = {
  'doctors.update': { table: 'doctors', entity: 'doctor' },
  'doctors.delete': { table: 'doctors', entity: 'doctor' },
  'hospitals.update': { table: 'hospitals', entity: 'hospital' },
  'hospitals.set_verification': { table: 'hospitals', entity: 'hospital' },
  'hospitals.delete': { table: 'hospitals', entity: 'hospital' },
  'categories.update': { table: 'categories', entity: 'category' },
  'categories.delete': { table: 'categories', entity: 'category' },
  'locations.update': { table: 'locations', entity: 'location' },
  'locations.delete': { table: 'locations', entity: 'location' },
  'ambulance.update': { table: 'ambulance_services', entity: 'ambulance' },
  'ambulance.set_verification': { table: 'ambulance_services', entity: 'ambulance' },
  'ambulance.delete': { table: 'ambulance_services', entity: 'ambulance' },
  'blood_donors.update': { table: 'blood_donors', entity: 'blood_donor' },
  'blood_donors.set_verification': { table: 'blood_donors', entity: 'blood_donor' },
  'blood_donors.delete': { table: 'blood_donors', entity: 'blood_donor' },
  'articles.update': { table: 'articles', entity: 'article' },
  'articles.delete': { table: 'articles', entity: 'article' },
  'polls.update': { table: 'polls', entity: 'poll' },
  'polls.close': { table: 'polls', entity: 'poll' },
  'polls.delete': { table: 'polls', entity: 'poll' },
  'custom_pages.update': { table: 'custom_pages', entity: 'custom_page' },
  'custom_pages.delete': { table: 'custom_pages', entity: 'custom_page' },
  'leads.set_status': { table: 'leads', entity: 'lead' },
  'reviews.reply': { table: 'reviews', entity: 'review' },
  'notifications.update': { table: 'notifications', entity: 'notification' },
  'notifications.retry_push': { table: 'notifications', entity: 'notification' },
  'ads.update': { table: 'ads', entity: 'ad' },
  'ads.delete': { table: 'ads', entity: 'ad' },
  'subscription_plans.update': { table: 'subscription_plans', entity: 'subscription_plan' },
  'subscriptions.update': { table: 'subscriptions', entity: 'subscription' },
  'subscriptions.delete': { table: 'subscriptions', entity: 'subscription' },
};

/** Tables whose rows are soft-deleted: a row with deleted_at set no longer exists for admins. */
export const SOFT_DELETE_TABLES: ReadonlySet<string> = new Set([
  'doctors', 'hospitals', 'categories', 'locations', 'ambulance_services',
  'blood_donors', 'articles', 'polls', 'custom_pages', 'ads',
]);

export type Snapshot = {
  label: string | null;
  updated_at: string | null;
  /** Current values (redacted) of the fields the action would write. */
  fields: Record<string, unknown>;
  taken_at: string;
};

export type DiffRow = { key: string; before: unknown; after: unknown; before_known: boolean; changed: boolean };

export type Review = {
  label: string | null;
  diff: DiffRow[];
  kind: 'create' | 'update' | 'delete' | 'other';
  /** The target was edited (or removed) after the agent proposed the action. */
  stale: boolean;
  stale_keys: string[];
  target_missing: boolean;
};

// `review_text` so an approver of reviews.reply sees WHICH review is being answered (public content once approved).
const LABEL_KEYS = ['name', 'title', 'question', 'full_name', 'slug', 'review_text'] as const;

type Row = Record<string, unknown>;
const isObj = (v: unknown): v is Row => v !== null && typeof v === 'object' && !Array.isArray(v);

export function rowLabel(row: Row | null | undefined): string | null {
  if (!row) return null;
  for (const k of LABEL_KEYS) {
    const v = row[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 120);
  }
  return null;
}

export function isMissing(table: string, row: Row | null | undefined): boolean {
  if (!row) return true;
  return SOFT_DELETE_TABLES.has(table) && row.deleted_at != null;
}

/** Values of the body's top-level keys that exist as columns on the row. */
export function pickFields(row: Row | null | undefined, bodyKeys: string[], entity: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!row) return out;
  for (const k of bodyKeys) if (k in row) out[k] = row[k];
  return redactAudit(out, entity) as Record<string, unknown>;
}

export function takeSnapshot(row: Row | null | undefined, body: unknown, entity: string, now = new Date()): Snapshot {
  const keys = isObj(body) ? Object.keys(body) : [];
  return {
    label: entity === 'blood_donor' || entity === 'lead' ? null : rowLabel(row),
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
    fields: pickFields(row, keys, entity),
    taken_at: now.toISOString(),
  };
}

export function computeDiff(before: Record<string, unknown> | null, body: unknown, entity: string): DiffRow[] {
  if (!isObj(body)) return [];
  const afterRedacted = redactAudit(body, entity) as Row;
  return Object.keys(body).map((key) => {
    const known = before !== null && key in before;
    const b = known ? before![key] : null;
    const a = afterRedacted[key];
    return { key, before: b, after: a, before_known: known, changed: !known || stableStringify(b) !== stableStringify(a) };
  });
}

/**
 * Build the review shown to the approver.
 * `snapshot` is what the target looked like at proposal time; `current` is the
 * row now (null if it no longer exists).
 */
export function buildReview(input: {
  operation: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body: unknown;
  hasTarget: boolean;
  snapshot: Snapshot | null;
  current: Row | null | undefined;
}): Review {
  const target = OPERATION_TARGETS[input.operation];
  const kind: Review['kind'] = input.method === 'DELETE' ? 'delete' : input.hasTarget ? 'update' : input.method === 'POST' ? 'create' : 'other';

  if (!input.hasTarget || !target) {
    const entity = input.operation.split('.')[0] ?? '';
    return { label: null, diff: computeDiff(null, input.body, entity), kind, stale: false, stale_keys: [], target_missing: false };
  }

  const missing = isMissing(target.table, input.current);
  const bodyKeys = isObj(input.body) ? Object.keys(input.body) : [];
  const nowFields = pickFields(input.current, bodyKeys, target.entity);
  const label = (target.entity === 'blood_donor' || target.entity === 'lead' ? null : rowLabel(input.current)) ?? input.snapshot?.label ?? null;

  let stale = false;
  const staleKeys: string[] = [];
  if (input.snapshot && !missing) {
    const cur = typeof input.current?.updated_at === 'string' ? input.current.updated_at : null;
    if (input.snapshot.updated_at && cur && cur !== input.snapshot.updated_at) stale = true;
    for (const k of Object.keys(input.snapshot.fields)) {
      if (stableStringify(input.snapshot.fields[k]) !== stableStringify(nowFields[k])) {
        staleKeys.push(k);
        stale = true;
      }
    }
  }
  if (missing) stale = true;

  return {
    label,
    diff: kind === 'delete' ? [] : computeDiff(missing ? null : nowFields, input.body, target.entity),
    kind,
    stale,
    stale_keys: staleKeys,
    target_missing: missing,
  };
}

/**
 * Refusals decided when an action is PROPOSED, so the agent hears "no" at once instead of the approver
 * discovering it later. `current` is the live target row. null = nothing to refuse.
 */
export function proposalRefusal(operation: string, current: Row | null | undefined, body: unknown): string | null {
  if (operation === 'notifications.update' || operation === 'notifications.retry_push') {
    if (!current) return null;
    if (current.type === 'personal') return 'Personal notifications cannot be edited or retried by an agent.';
    if (operation === 'notifications.update' && current.push_dispatched_at != null) {
      return 'This notification was already pushed to devices; an agent may only edit notifications that have not been pushed.';
    }
    return null;
  }
  if (operation !== 'reviews.reply' || !current || !isObj(body)) return null;
  const reply = body.admin_reply;
  // Clearing a reply is always allowed.
  if (typeof reply !== 'string' || !reply.trim()) return null;
  if (current.deleted_at != null || current.status !== 'approved') {
    return 'Only an approved review can receive a reply. Approve the review first (decide), then propose the reply.';
  }
  return null;
}

type InventoryRow = { blood_group: string; stock_level: string };

/** Current stock vs the proposed levels, per blood group, so the approver sees what actually changes. */
export function inventoryDiff(current: InventoryRow[], body: unknown): DiffRow[] {
  if (!isObj(body) || !Array.isArray(body.inventory)) return [];
  const now = new Map(current.map((r) => [r.blood_group, r.stock_level]));
  const rows: DiffRow[] = [];
  for (const entry of body.inventory) {
    if (!isObj(entry) || typeof entry.blood_group !== 'string') continue;
    const before = now.get(entry.blood_group) ?? null;
    const after = typeof entry.stock_level === 'string' ? entry.stock_level : null;
    rows.push({ key: `stock ${entry.blood_group}`, before, after, before_known: true, changed: before !== after });
  }
  return rows;
}
