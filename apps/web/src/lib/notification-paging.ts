/**
 * Keyset pagination for the notifications list (newest first, ties broken by id).
 * Pure helpers shared by the server query, the API route and the client.
 */
export const NOTIFICATIONS_PAGE_SIZE = 30;
/** Most ids the mark-all-read endpoint accepts per request. */
export const MARK_READ_BATCH = 50;

export type NotificationCursor = { created_at: string; id: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parses a cursor from request params; null when missing or malformed. */
export function parseCursor(createdAt: string | null, id: string | null): NotificationCursor | null {
  if (!createdAt || !id || !UUID_RE.test(id)) return null;
  const t = new Date(createdAt);
  if (Number.isNaN(t.getTime())) return null;
  return { created_at: t.toISOString(), id };
}

/** PostgREST `or()` filter selecting rows strictly older than the cursor. */
export function olderThanFilter(c: NotificationCursor): string {
  return `created_at.lt.${c.created_at},and(created_at.eq.${c.created_at},id.lt.${c.id})`;
}

/** Cursor pointing at the last item of a page, or null for an empty page. */
export function cursorAfter(items: readonly { created_at: string; id: string }[]): NotificationCursor | null {
  const last = items[items.length - 1];
  return last ? { created_at: last.created_at, id: last.id } : null;
}

/** Appends `next` to `current`, skipping ids already present (a page can overlap after new items arrive). */
export function appendUnique<T extends { id: string }>(current: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(current.map((n) => n.id));
  return [...current, ...next.filter((n) => !seen.has(n.id))];
}

/** Splits ids into request-sized batches. */
export function batches<T>(items: readonly T[], size: number = MARK_READ_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
