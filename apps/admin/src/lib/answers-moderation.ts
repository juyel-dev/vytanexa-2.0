/**
 * Pure helpers for the community-answers moderation queue (#129).
 *
 * No `server-only`, no I/O: imported by the page, the client queue and the
 * bulk route, and unit-tested with node:test (like audit-redact.ts).
 */

export const ANSWER_TABS = ['pending', 'approved', 'rejected'] as const;
export type AnswerTab = (typeof ANSWER_TABS)[number];
export type AnswerAction = 'approve' | 'reject';

/** `?status=` → a known tab; anything else (missing, junk, array) falls back to pending. */
export function resolveAnswerTab(raw: string | string[] | undefined | null): AnswerTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (ANSWER_TABS as readonly string[]).includes(value ?? '') ? (value as AnswerTab) : 'pending';
}

export type BulkOutcome = {
  /** Rows the pending-only UPDATE really changed. */
  updated: number;
  /** Requested rows that were NOT changed (already moderated, deleted or unknown). */
  skipped: number;
  skippedIds: string[];
};

/**
 * Compare the requested ids with the ids the race-safe UPDATE ... WHERE
 * status = 'pending' returned. Duplicate request ids are counted once.
 */
export function summarizeBulk(requestedIds: string[], updatedIds: string[]): BulkOutcome {
  const unique = [...new Set(requestedIds)];
  const done = new Set(updatedIds);
  const skippedIds = unique.filter((id) => !done.has(id));
  return { updated: unique.length - skippedIds.length, skipped: skippedIds.length, skippedIds };
}

/** Toast text (Bengali, hardcoded like the rest of admin) for a finished bulk call. */
export function describeBulkOutcome(
  action: AnswerAction,
  outcome: Pick<BulkOutcome, 'updated' | 'skipped'>
): string {
  const verb = action === 'approve' ? 'অনুমোদিত' : 'প্রত্যাখ্যাত';
  const icon = action === 'approve' ? '✅' : '❌';
  const base = `${icon} ${outcome.updated} টি ${verb}`;
  return outcome.skipped > 0 ? `${base} · ${outcome.skipped} টি আগেই প্রক্রিয়া করা হয়েছিল` : base;
}

/** Case-insensitive match over the answer body, parent question title and author. */
export function matchesAnswerSearch(
  item: { body: string; question_title: string; author_name: string | null },
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    item.body.toLowerCase().includes(q) ||
    item.question_title.toLowerCase().includes(q) ||
    (item.author_name ?? '').toLowerCase().includes(q)
  );
}
