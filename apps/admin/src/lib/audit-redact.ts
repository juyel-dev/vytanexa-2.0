/**
 * Redaction for audit before/after snapshots.
 *
 * Pure module (no server-only, no I/O) so it is unit-testable and usable on
 * both the write path (audit.ts) and the read path (audit-log page).
 *
 * Rules
 *  - Secrets (passwords, tokens, OTPs, keys, payment refs) are replaced in
 *    EVERY entity.
 *  - For entities that hold personal data of members of the public (leads,
 *    blood donors, users, reviews, questions, answers, data reports) phone
 *    numbers and emails are masked, and — for leads, donors and users — names.
 *  - Public business contacts (a doctor's or hospital's phone, the site's
 *    contact details) are kept: they are published data and needed to see
 *    what an edit changed.
 */

const MAX_DEPTH = 8;

/** Entities whose rows describe members of the public. */
export const PERSONAL_ENTITIES: ReadonlySet<string> = new Set([
  'lead',
  'blood_donor',
  'user',
  'review',
  'review_bulk',
  'question',
  'question_bulk',
  'answer',
  'data_report',
  'data_report_bulk',
  'page_submission',
]);

/** Subset where the person's name is itself personal data (not a public display name). */
const NAME_PERSONAL_ENTITIES: ReadonlySet<string> = new Set(['lead', 'blood_donor', 'user', 'page_submission']);

const SECRET_KEY = /(^|_)(password|passwd|secret|otp|token|token_hash|api_key|private_key|p256dh|auth_key|payment_ref)($|_)/i;
const PHONE_KEY = /(^|_)(phone|mobile|whatsapp|msisdn)($|_)/i;
const EMAIL_KEY = /(^|_)email($|_)/i;
const NAME_KEY = /(^|_)name$/i;

export const REDACTED = '[redacted]';

export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 4) return '•••';
  return `${'•'.repeat(digits.length - 2)}${digits.slice(-2)}`;
}

export function maskEmail(value: string): string {
  const at = value.indexOf('@');
  if (at < 1) return '•••';
  return `${value[0]}•••${value.slice(at)}`;
}

function maskName(value: string): string {
  const trimmed = value.trim();
  return trimmed ? `${trimmed[0]}•••` : '•••';
}

function redactKey(key: string, value: unknown, personal: boolean, nameToo: boolean): unknown {
  if (value === null || value === undefined) return value;
  if (SECRET_KEY.test(key)) return REDACTED;
  if (typeof value === 'string') {
    if (personal && PHONE_KEY.test(key)) return maskPhone(value);
    if (personal && EMAIL_KEY.test(key)) return maskEmail(value);
    if (nameToo && NAME_KEY.test(key)) return maskName(value);
  }
  return undefined; // not handled here → recurse / keep
}

function walk(value: unknown, personal: boolean, nameToo: boolean, depth: number): unknown {
  if (depth > MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((v) => walk(v, personal, nameToo, depth + 1));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      const handled = redactKey(key, v, personal, nameToo);
      out[key] = handled !== undefined ? handled : walk(v, personal, nameToo, depth + 1);
    }
    return out;
  }
  return value;
}

/** Returns a redacted deep copy of an audit snapshot for the given entity type. */
export function redactAudit(value: unknown, entityType: string): unknown {
  if (value === null || value === undefined) return value;
  const personal = PERSONAL_ENTITIES.has(entityType);
  const nameToo = NAME_PERSONAL_ENTITIES.has(entityType);
  return walk(value, personal, nameToo, 0);
}
