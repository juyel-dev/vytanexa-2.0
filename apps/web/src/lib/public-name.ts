/**
 * The name shown next to a public review, question or answer. Health content is sensitive, so we
 * never publish a full legal name or an email: "Juyel Hossain" becomes "Juyel H.".
 * Works for any script (Bengali, Hindi, Latin). Returns '' when nothing usable exists.
 */
export const PUBLIC_NAME_FALLBACK = 'Vytanexa user';

const MAX_TOKEN = 24;

function clean(raw: string): string[] {
  return raw
    .normalize('NFC')
    .replace(/[\p{C}\p{Extended_Pictographic}]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, ''))
    .filter((t) => /\p{L}/u.test(t));
}

/** First candidate with a usable name wins; an email-like candidate contributes only its local part. */
export function publicDisplayName(...candidates: Array<string | null | undefined>): string {
  for (const c of candidates) {
    if (!c || !c.trim()) continue;
    const local = c.includes('@') ? c.split('@')[0]!.replace(/[._+-]+/g, ' ').replace(/\d+/g, ' ') : c;
    const tokens = clean(local);
    if (tokens.length === 0) continue;
    const first = [...tokens[0]!].slice(0, MAX_TOKEN).join('');
    const last = tokens.length > 1 ? tokens[tokens.length - 1]! : null;
    const initial = last ? [...last][0] : null;
    return initial ? `${first} ${initial}.` : first;
  }
  return '';
}
