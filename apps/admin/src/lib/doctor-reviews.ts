/** Doctor self-edit review (admin side). Pure helpers, no I/O. */

export const REVIEW_DECISIONS = ['approve', 'revert'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export type ReviewInput = { decision: ReviewDecision; restoreBadge: boolean };

export function parseReviewDecision(body: unknown): ReviewInput | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Invalid request' };
  const b = body as Record<string, unknown>;
  if (!(REVIEW_DECISIONS as readonly unknown[]).includes(b.decision)) return { error: 'Decision must be approve or revert' };
  if (b.restoreBadge !== undefined && typeof b.restoreBadge !== 'boolean') return { error: 'restoreBadge must be true or false' };
  return { decision: b.decision as ReviewDecision, restoreBadge: b.restoreBadge === true };
}

/** Revision ids are bigints in the database; accept only plain positive integers. */
export function parseRevisionId(value: string): number | null {
  if (!/^[1-9][0-9]{0,15}$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

export function reviewErrorFor(message: string | undefined): { status: number; message: string } | null {
  switch ((message ?? '').trim()) {
    case 'revision_not_found':
      return { status: 404, message: 'Change not found' };
    case 'revision_not_pending':
      return { status: 409, message: 'This change was already reviewed' };
    case 'invalid_decision':
      return { status: 400, message: 'Decision must be approve or revert' };
    default:
      return null;
  }
}

const FIELD_LABELS: Record<string, string> = {
  name_translations: 'Name',
  degree: 'Qualifications',
  category_id: 'Specialty',
  registration_no: 'Registration number',
  registration_council: 'Registration council',
};

export function fieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? key;
}

/** Readable text for a stored value: translations as "en: X; bn: Y", lists comma-separated, null as a dash. */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>).map(([k, v]) => `${k}: ${String(v)}`);
    return parts.length ? parts.join('; ') : '—';
  }
  return String(value);
}

export type ChangeLine = { key: string; label: string; before: string; after: string };

/** The flagged fields of a revision as before/after lines (only keys that are in `after`). */
export function changeLines(changes: unknown): { lines: ChangeLine[]; badgeRemoved: boolean } {
  const c = (changes && typeof changes === 'object' ? changes : {}) as Record<string, unknown>;
  const before = (c.before && typeof c.before === 'object' ? c.before : {}) as Record<string, unknown>;
  const after = (c.after && typeof c.after === 'object' ? c.after : {}) as Record<string, unknown>;
  const lines = Object.keys(after)
    .filter((k) => k in FIELD_LABELS)
    .map((key) => ({ key, label: fieldLabel(key), before: formatValue(before[key]), after: formatValue(after[key]) }));
  return { lines, badgeRemoved: c.badge_removed === true };
}
