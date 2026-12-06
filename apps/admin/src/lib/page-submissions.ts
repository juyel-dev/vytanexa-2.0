/**
 * Pure helpers for the page_submissions inbox (#118).
 *
 * No `server-only`, no I/O: used by the server page and the client inbox and
 * unit-tested with node:test. Everything returned here is PLAIN TEXT — callers
 * render it through React (escaped) and never as HTML.
 */

export const SUBMISSION_FILTERS = ['new', 'handled', 'all'] as const;
export type SubmissionFilter = (typeof SUBMISSION_FILTERS)[number];

export const SUBMISSIONS_PER_PAGE = 25;
const MAX_PAGE = 10_000;
const MAX_VALUE_CHARS = 2_000;

/** `?filter=` → known filter; an inbox opens on the unhandled ones by default. */
export function resolveSubmissionFilter(raw: string | string[] | undefined | null): SubmissionFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (SUBMISSION_FILTERS as readonly string[]).includes(value ?? '') ? (value as SubmissionFilter) : 'new';
}

/** `?page=` → integer in [1, MAX_PAGE]; junk becomes 1. */
export function parsePageNumber(raw: string | string[] | undefined | null): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_PAGE);
}

export function totalPages(count: number, perPage: number = SUBMISSIONS_PER_PAGE): number {
  return Math.max(1, Math.ceil(Math.max(0, count) / perPage));
}

export type SubmissionField = { key: string; label: string; value: string };

const EMPTY = '—';

function clip(text: string): string {
  return text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}…` : text;
}

/** One submitted value as display text. Never throws, never returns HTML. */
export function formatSubmissionValue(value: unknown): string {
  if (value === null || value === undefined) return EMPTY;
  if (typeof value === 'boolean') return value ? 'হ্যাঁ' : 'না';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : EMPTY;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? clip(trimmed) : EMPTY;
  }
  try {
    return clip(JSON.stringify(value) ?? EMPTY);
  } catch {
    return EMPTY;
  }
}

type FieldDef = { key: string; label: string };

/** The `report_form` block at `blockIndex`, as { key, label } pairs (empty if it is not one any more). */
function fieldDefinitions(blocks: unknown, blockIndex: number): FieldDef[] {
  if (!Array.isArray(blocks)) return [];
  const block = blocks[blockIndex] as { type?: unknown; fields?: unknown } | null | undefined;
  if (!block || typeof block !== 'object' || block.type !== 'report_form' || !Array.isArray(block.fields)) return [];
  const out: FieldDef[] = [];
  for (const f of block.fields as unknown[]) {
    const field = f as { key?: unknown; label?: unknown } | null;
    if (field && typeof field.key === 'string' && field.key) {
      out.push({ key: field.key, label: typeof field.label === 'string' && field.label.trim() ? field.label.trim() : field.key });
    }
  }
  return out;
}

/**
 * Turn a stored submission into `label: value` rows.
 *  - fields defined on the page block come first, in the block's order (blank → "—");
 *  - keys in the submission that the block no longer defines (field renamed or
 *    removed after the visitor submitted) follow, labelled by their raw key.
 */
export function describeSubmission(blocks: unknown, blockIndex: number, data: unknown): SubmissionField[] {
  const record =
    data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const defs = fieldDefinitions(blocks, blockIndex);
  const seen = new Set<string>();
  const rows: SubmissionField[] = [];

  for (const def of defs) {
    if (seen.has(def.key)) continue;
    seen.add(def.key);
    rows.push({ key: def.key, label: def.label, value: formatSubmissionValue(record[def.key]) });
  }
  for (const [key, value] of Object.entries(record)) {
    if (seen.has(key)) continue;
    rows.push({ key, label: key, value: formatSubmissionValue(value) });
  }
  return rows;
}
