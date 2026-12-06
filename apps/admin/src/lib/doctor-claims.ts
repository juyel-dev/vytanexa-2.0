/**
 * Doctor claims and invites (admin side). Pure helpers, no I/O.
 *
 * An invite is a 256-bit random token. Only its SHA-256 hex digest is stored
 * (`doctor_claim_invites.token_hash`); the DB function `redeem_doctor_invite`
 * hashes the presented token the same way. The token itself is shown once, in the
 * link the admin copies. It travels in the URL fragment (`#token=...`) so it is
 * never sent to a server, a log or a Referer header.
 */
import { createHash, randomBytes } from 'node:crypto';

export const INVITE_DEFAULT_DAYS = 7;
export const INVITE_MAX_DAYS = 30;
export const CLAIM_NOTE_MAX = 1000;
export const CLAIM_DECISIONS = ['approve', 'reject'] as const;
export type ClaimDecision = (typeof CLAIM_DECISIONS)[number];
export const CLAIM_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export function generateInviteToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Whole days between 1 and INVITE_MAX_DAYS; undefined means the default; anything else is invalid (null). */
export function parseInviteDays(value: unknown): number | null {
  if (value === undefined || value === null) return INVITE_DEFAULT_DAYS;
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  return value >= 1 && value <= INVITE_MAX_DAYS ? value : null;
}

export function inviteExpiry(days: number, now: Date = new Date()): Date {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

export function buildInviteUrl(token: string, webOrigin: string): string {
  return `${webOrigin.replace(/\/+$/, '')}/doctor/join#token=${token}`;
}

export function inviteMessage(doctorName: string, url: string, days: number): string {
  return [
    `Hello Dr. ${doctorName.replace(/^dr\.?\s+/i, '')},`,
    '',
    'Your Vytanexa profile is ready. Open this link to take over your profile and keep it up to date yourself:',
    url,
    '',
    `The link works once and expires in ${days} day${days === 1 ? '' : 's'}.`,
  ].join('\n');
}

export type DecisionInput = { decision: ClaimDecision; note: string | null; replace: boolean };

export function parseDecision(body: unknown): DecisionInput | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Invalid request' };
  const b = body as Record<string, unknown>;
  if (!(CLAIM_DECISIONS as readonly unknown[]).includes(b.decision)) return { error: 'Decision must be approve or reject' };
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length > CLAIM_NOTE_MAX) return { error: `Note must be at most ${CLAIM_NOTE_MAX} characters` };
  if (b.replace !== undefined && typeof b.replace !== 'boolean') return { error: 'replace must be true or false' };
  return { decision: b.decision as ClaimDecision, note: note || null, replace: b.replace === true };
}

/** Maps a DB exception message from the claim functions to an HTTP status and text. */
export function claimErrorFor(message: string | undefined): { status: number; message: string } | null {
  switch ((message ?? '').trim()) {
    case 'claim_not_found':
      return { status: 404, message: 'Claim not found' };
    case 'claim_not_pending':
      return { status: 409, message: 'This claim was already decided' };
    case 'doctor_already_claimed':
      return {
        status: 409,
        message: 'This doctor already has an owner. Use "Approve and transfer" to give the profile to the claimant.',
      };
    case 'user_already_has_profile':
      return { status: 409, message: 'The claimant already owns another doctor profile' };
    case 'invalid_decision':
      return { status: 400, message: 'Decision must be approve or reject' };
    default:
      return null;
  }
}
