/**
 * Pure helpers for the admin Symptoms manager (#140).
 *
 * No `server-only`, no I/O: shared by the page, the client manager, the API
 * routes and the unit tests. Everything here mirrors how the public web app
 * READS the data (apps/web/src/lib/queries/symptom-*.ts, packages/i18n
 * resolve-field.ts), because that is what decides what an editor may save.
 */

export const LOCALES = ['bn', 'en', 'hi'] as const;
export type Locale = (typeof LOCALES)[number];
export type LocalizedText = Record<Locale, string>;

export const MAX_ITEMS = 20;
export const MAX_CATEGORY_LINKS = 20;

export function emptyLocalized(): LocalizedText {
  return { bn: '', en: '', hi: '' };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** DB JSON → editable { bn, en, hi } (anything malformed becomes empty strings). */
export function localizedFromJson(json: unknown): LocalizedText {
  const out = emptyLocalized();
  if (!isRecord(json)) return out;
  for (const l of LOCALES) {
    const v = json[l];
    if (typeof v === 'string') out[l] = v;
  }
  return out;
}

/** DB JSON array → editable items; non-array input becomes []. */
export function itemsFromJson(json: unknown): LocalizedText[] {
  return Array.isArray(json) ? json.map(localizedFromJson) : [];
}

/**
 * Keep only non-empty, trimmed locale values.
 *
 * Why not store ''? The web resolves `record[locale]` as soon as it is a STRING
 * (even ''), so `{"bn":"জ্বর","en":""}` renders a blank English title instead of
 * falling back to Bengali. Omitting the key makes the fallback chain work.
 */
export function compactLocalized(value: Partial<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of LOCALES) {
    const v = (value[l] ?? '').trim();
    if (v) out[l] = v;
  }
  return out;
}

/**
 * Next translations object = locales this editor does not manage (kept as they
 * were, so nothing is silently lost) + the managed locales that are non-empty
 * (so clearing a field really removes it).
 */
export function mergeTranslations(existing: unknown, next: Partial<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  if (isRecord(existing)) {
    for (const [k, v] of Object.entries(existing)) {
      if (!(LOCALES as readonly string[]).includes(k) && typeof v === 'string') out[k] = v;
    }
  }
  return { ...out, ...compactLocalized(next) };
}

/** Trim each item, drop items with no text in any locale, cap the count. */
export function cleanItemList(items: Partial<Record<string, string>>[]): Record<string, string>[] {
  return items.map(compactLocalized).filter((i) => Object.keys(i).length > 0).slice(0, MAX_ITEMS);
}

/** Title for lists: bn, then en, then hi, then the slug. */
export function symptomTitle(row: { title_translations: unknown; slug: string }): string {
  const t = localizedFromJson(row.title_translations);
  return t.bn.trim() || t.en.trim() || t.hi.trim() || row.slug;
}

/** Category (specialty) label for pickers and chips: bn → en → hi → slug. */
export function categoryLabel(c: { name_translations: unknown; slug: string }): string {
  return symptomTitle({ title_translations: c.name_translations, slug: c.slug });
}

/** Case-insensitive match over every title language and the slug. */
export function matchesSymptomSearch(row: { title_translations: unknown; slug: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const t = localizedFromJson(row.title_translations);
  return [t.bn, t.en, t.hi, row.slug].some((s) => s.toLowerCase().includes(q));
}

// ---------------------------------------------------------------------------
// Cover image
// ---------------------------------------------------------------------------

/**
 * Hosts the public web app can render with next/image. MIRROR of
 * `images.remotePatterns` in apps/web/next.config.* — keep in sync. A cover on
 * another host would be a broken image (or a render error) on the public page.
 */
export const COVER_HOST_HINT =
  '*.supabase.co (Storage public), i.ibb.co, images.unsplash.com, picsum.photos, placehold.co, via.placeholder.com, *.placeholder.com';

const EXACT_HOSTS = new Set(['i.ibb.co', 'images.unsplash.com', 'picsum.photos', 'placehold.co', 'via.placeholder.com']);
const SUPABASE_PATH = '/storage/v1/object/public/';

function matchesWildcardHost(host: string, suffix: string): boolean {
  // "*.suffix" = exactly one label in front of the suffix (same as Next's `*`).
  if (!host.endsWith(`.${suffix}`)) return false;
  const label = host.slice(0, -(suffix.length + 1));
  return label.length > 0 && !label.includes('.');
}

/** null = fine; otherwise a Bengali message for the editor. */
export function coverImageProblem(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'কভার ছবির URL সঠিক নয়';
  }
  if (url.protocol !== 'https:') return 'কভার ছবির URL অবশ্যই https:// দিয়ে শুরু হতে হবে';
  const host = url.hostname.toLowerCase();
  if (EXACT_HOSTS.has(host) || matchesWildcardHost(host, 'placeholder.com')) return null;
  if (matchesWildcardHost(host, 'supabase.co')) {
    return url.pathname.startsWith(SUPABASE_PATH)
      ? null
      : 'Supabase ছবির লিংক /storage/v1/object/public/ দিয়ে শুরু হতে হবে';
  }
  return `এই হোস্টের ছবি সাইটে দেখানো যাবে না। অনুমোদিত: ${COVER_HOST_HINT}`;
}

// ---------------------------------------------------------------------------
// symptom_categories links
// ---------------------------------------------------------------------------

/** Remove duplicates, keep the first occurrence (= the editor's chosen order). */
export function dedupeIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

export type LinkPlan = {
  /** Rows to upsert: every wanted category with its new position. */
  rows: { category_id: string; display_order: number }[];
  /** Existing links that are no longer wanted. */
  removeIds: string[];
  /** False when set AND order are identical, so no write is needed. */
  changed: boolean;
};

/** existing = current links in display order; wanted = the editor's ordered list. */
export function planCategoryLinks(existing: string[], wanted: string[]): LinkPlan {
  const next = dedupeIds(wanted);
  const keep = new Set(next);
  const removeIds = dedupeIds(existing).filter((id) => !keep.has(id));
  const same = existing.length === next.length && existing.every((id, i) => id === next[i]);
  return {
    rows: next.map((category_id, i) => ({ category_id, display_order: i })),
    removeIds,
    changed: !same,
  };
}
