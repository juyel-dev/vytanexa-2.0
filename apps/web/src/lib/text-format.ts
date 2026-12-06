/** Initials for an avatar: first letters of up to two name words, ignoring honorifics (Dr., ডা.). */
export function initialsOf(name: string, fallback = '?'): string {
  const words = name
    .replace(/^(dr|doctor|ডা|ডাঃ|ডাক্তার)\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = (w: string) => Array.from(w)[0] ?? '';
  const letters = (words.length > 1 ? [words[0] ?? "", words[words.length - 1] ?? ""] : words.slice(0, 1)).map(first).join('');
  return (letters || fallback).toUpperCase();
}

/** Readable label for a snake_case key when no translation exists ("report_online" -> "Report online"). */
export function humanizeKey(key: string): string {
  const s = key.replace(/[_-]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : key;
}
