/**
 * Keyset cursor for /api/agent/pending: `created_at|id`. Ordering by created_at alone with a strict
 * `>` filter skips rows that share the last row's timestamp; adding id as a tiebreaker makes paging stable.
 * A bare timestamp (older clients) is still accepted and keeps the old behaviour.
 */
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type Cursor = { ts: string; id: string | null };

export function encodeCursor(createdAt: string, id: string): string {
  return `${createdAt}|${id}`;
}

export function parseCursor(value: string): Cursor | null {
  const [ts, id, ...rest] = value.split('|');
  if (rest.length || !ts || !ISO.test(ts) || Number.isNaN(Date.parse(ts))) return null;
  if (id !== undefined && !UUID.test(id)) return null;
  return { ts, id: id ?? null };
}

/** PostgREST `.or()` expression selecting rows strictly after the cursor in (created_at, id) order. */
export function afterFilter(c: Cursor): string {
  const ts = `"${c.ts}"`;
  if (!c.id) return `created_at.gt.${ts}`;
  return `created_at.gt.${ts},and(created_at.eq.${ts},id.gt.${c.id})`;
}
