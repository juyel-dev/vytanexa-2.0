/** Pure helpers for the doctor portal (no I/O). */

export const DOCTOR_TERMS_VERSION = '2026-12-v1';
export const INVITE_STORAGE_KEY = 'vytanexa.doctorInvite';
export const REGISTRATION_MIN = 3;

const TOKEN_RE = /^[A-Za-z0-9_-]{20,200}$/;

/** Reads `#token=<value>` from a URL fragment; returns null for anything that is not a plausible token. */
export function readInviteToken(hash: string): string | null {
  const m = /^#?token=([^&]*)/.exec(hash);
  const raw = m?.[1] ?? '';
  return TOKEN_RE.test(raw) ? raw : null;
}

export function isPlausibleToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && TOKEN_RE.test(value);
}

/** Maps a database exception message to a key under `doctorPortal.errors`. */
export type PortalErrorKey =
  | 'signedOut'
  | 'inviteInvalid'
  | 'alreadyHasProfile'
  | 'doctorAlreadyClaimed'
  | 'claimAlreadyPending'
  | 'tooManyClaims'
  | 'doctorNotFound'
  | 'consentRequired'
  | 'registrationRequired'
  | 'generic';

export function portalErrorKey(message: string | undefined): PortalErrorKey {
  switch ((message ?? '').trim()) {
    case 'not_authenticated':
      return 'signedOut';
    case 'invite_invalid':
      return 'inviteInvalid';
    case 'already_has_profile':
      return 'alreadyHasProfile';
    case 'doctor_already_claimed':
      return 'doctorAlreadyClaimed';
    case 'claim_already_pending':
      return 'claimAlreadyPending';
    case 'too_many_claims':
      return 'tooManyClaims';
    case 'doctor_not_found':
      return 'doctorNotFound';
    case 'consent_required':
      return 'consentRequired';
    default:
      return 'generic';
  }
}

export type CompletenessInput = {
  photo_url: string | null;
  bio_translations: unknown;
  degree: string[] | null;
  expertise_tags: string[] | null;
  languages: string[] | null;
  experience_years: number | null;
  chamber_count: number | null;
};

export const COMPLETENESS_KEYS = ['photo', 'bio', 'degree', 'expertise', 'languages', 'experience', 'chamber'] as const;
export type CompletenessKey = (typeof COMPLETENESS_KEYS)[number];

function hasText(v: unknown): boolean {
  return !!v && typeof v === 'object' && Object.values(v as Record<string, unknown>).some((x) => typeof x === 'string' && x.trim() !== '');
}

export function profileCompleteness(d: CompletenessInput): { percent: number; missing: CompletenessKey[] } {
  const done: Record<CompletenessKey, boolean> = {
    photo: !!d.photo_url,
    bio: hasText(d.bio_translations),
    degree: (d.degree?.length ?? 0) > 0,
    expertise: (d.expertise_tags?.length ?? 0) > 0,
    languages: (d.languages?.length ?? 0) > 0,
    experience: (d.experience_years ?? 0) > 0,
    chamber: (d.chamber_count ?? 0) > 0,
  };
  const missing = COMPLETENESS_KEYS.filter((k) => !done[k]);
  const percent = Math.round(((COMPLETENESS_KEYS.length - missing.length) / COMPLETENESS_KEYS.length) * 100);
  return { percent, missing };
}
