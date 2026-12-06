/** Doctor profile photo review (admin side). Pure helpers, no I/O. */

export const PHOTO_DECISIONS = ['approve', 'reject'] as const;
export type PhotoDecision = (typeof PHOTO_DECISIONS)[number];
export const PHOTO_NOTE_MAX = 500;

export type PhotoDecisionInput = { decision: PhotoDecision; note: string | null };

export function parsePhotoDecision(body: unknown): PhotoDecisionInput | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Invalid request' };
  const b = body as Record<string, unknown>;
  if (!(PHOTO_DECISIONS as readonly unknown[]).includes(b.decision)) return { error: 'Decision must be approve or reject' };
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length > PHOTO_NOTE_MAX) return { error: `Note must be at most ${PHOTO_NOTE_MAX} characters` };
  return { decision: b.decision as PhotoDecision, note: note || null };
}

/** Where an approved submission lives in the public bucket: <doctor_id>/<submission_id>.webp */
export function approvedPhotoPath(doctorId: string, submissionId: string): string {
  return `${doctorId}/${submissionId}.webp`;
}

export function photoErrorFor(message: string | undefined): { status: number; message: string } | null {
  switch ((message ?? '').trim()) {
    case 'photo_not_found':
      return { status: 404, message: 'Photo not found' };
    case 'photo_not_pending':
      return { status: 409, message: 'This photo was already decided' };
    case 'invalid_photo_url':
      return { status: 500, message: 'The public photo address was not accepted' };
    case 'invalid_decision':
      return { status: 400, message: 'Decision must be approve or reject' };
    default:
      return null;
  }
}
