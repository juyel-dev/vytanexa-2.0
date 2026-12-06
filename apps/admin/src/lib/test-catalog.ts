/**
 * Pure helpers for the Test Catalog manager (#143). No server imports, so the unit tests
 * and the client components can share them with the API routes.
 */
export const MAX_ALIASES = 20;
export const MAX_ALIAS_LENGTH = 80;
export const MAX_NAME = 200;
export const MAX_CATEGORY = 80;
export const MAX_DISPLAY_ORDER = 100000;
export const CANONICAL_KEY_RE = /^[a-z0-9_]{1,60}$/;

export type TestNames = { bn?: unknown; en?: unknown; hi?: unknown } | null | undefined;

/** Trim, collapse whitespace, drop empties and case-insensitive duplicates (first spelling wins). */
export function normalizeAliases(list: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list ?? []) {
    const alias = String(raw).replace(/\s+/g, ' ').trim();
    if (!alias) continue;
    const key = alias.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(alias);
  }
  return out;
}

/** Splits a comma / newline separated input into aliases. */
export function parseAliasInput(text: string): string[] {
  return normalizeAliases(text.split(/[\n,]/));
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Display name: bn, then en, then hi, then the key. */
export function testName(row: { canonical_key: string; name_translations: unknown }): string {
  const n = (row.name_translations ?? {}) as Record<string, unknown>;
  return str(n.bn) || str(n.en) || str(n.hi) || row.canonical_key;
}

export function matchesTestSearch(
  row: { canonical_key: string; name_translations: unknown; aliases: readonly string[]; category: string | null },
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const n = (row.name_translations ?? {}) as Record<string, unknown>;
  const hay = [row.canonical_key, str(n.bn), str(n.en), str(n.hi), row.category ?? '', ...row.aliases];
  return hay.some((h) => h.toLowerCase().includes(q));
}

/** Popular first (as the public chips do), then display order, then name. */
export function sortCatalog<T extends { canonical_key: string; name_translations: unknown; is_popular: boolean; display_order: number }>(
  rows: readonly T[]
): T[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.is_popular) - Number(a.is_popular) ||
      a.display_order - b.display_order ||
      testName(a).localeCompare(testName(b)) ||
      a.canonical_key.localeCompare(b.canonical_key)
  );
}

/** Suggests a canonical key from an English name; empty when nothing usable remains. */
export function suggestCanonicalKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}
