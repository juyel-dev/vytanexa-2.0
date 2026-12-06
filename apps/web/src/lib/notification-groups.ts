/** Pure helpers for the notifications list and the unread badge. */

export type DayGroup = 'today' | 'yesterday' | 'earlier';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of the local calendar day containing `d`. */
function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Which bucket a timestamp falls in, relative to `now` (local calendar days). */
export function dayGroupOf(iso: string, now: Date = new Date()): DayGroup {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return 'earlier';
  const diff = startOfDay(now) - startOfDay(t);
  if (diff <= 0) return 'today'; // also covers slight clock skew into the future
  if (diff <= DAY_MS + 3_600_000) return 'yesterday'; // +1h tolerance for DST shifts
  return 'earlier';
}

/** Splits an already newest-first list into ordered, non-empty day groups. */
export function groupByDay<T extends { created_at: string }>(
  items: readonly T[],
  now: Date = new Date()
): { group: DayGroup; items: T[] }[] {
  const order: DayGroup[] = ['today', 'yesterday', 'earlier'];
  const buckets: Record<DayGroup, T[]> = { today: [], yesterday: [], earlier: [] };
  for (const item of items) buckets[dayGroupOf(item.created_at, now)].push(item);
  return order.filter((g) => buckets[g].length > 0).map((g) => ({ group: g, items: buckets[g] }));
}

/** Number of ids not yet read. */
export function unreadCount(ids: readonly string[], readIds: ReadonlySet<string>): number {
  let n = 0;
  for (const id of ids) if (!readIds.has(id)) n++;
  return n;
}

/** Badge text: nothing for 0, the number up to 9, then "9+". */
export function badgeLabel(count: number): string {
  if (count <= 0) return '';
  return count > 9 ? '9+' : String(count);
}
