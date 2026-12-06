/**
 * Chamber photos: shared rules for the admin upload route and the editor panel. One photo per kind,
 * so a chamber never holds more than three. Files are WebP only (the browser converts and shrinks
 * them first, which also drops EXIF/GPS data) and capped at 300 KB.
 */
export const CHAMBER_PHOTO_KINDS = ['signboard', 'entrance', 'inside'] as const;
export type ChamberPhotoKind = (typeof CHAMBER_PHOTO_KINDS)[number];

export const CHAMBER_PHOTO_MAX_BYTES = 300 * 1024;
export const CHAMBER_PHOTO_BUCKET = 'chamber-photos';

export const CHAMBER_PHOTO_KIND_LABELS: Record<ChamberPhotoKind, { title: string; hint: string }> = {
  signboard: { title: 'সাইনবোর্ড / সামনের দিক', hint: 'রাস্তা থেকে চেম্বার চেনার ছবি (সবচেয়ে দরকারি)' },
  entrance: { title: 'প্রবেশপথ / landmark', hint: 'গেট, সিঁড়ি বা কাছের পরিচিত জায়গা' },
  inside: { title: 'ভেতরের অপেক্ষার জায়গা', hint: 'রোগী বা মানুষের মুখ যেন না আসে' },
};

export function isChamberPhotoKind(value: unknown): value is ChamberPhotoKind {
  return typeof value === 'string' && (CHAMBER_PHOTO_KINDS as readonly string[]).includes(value);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** `<doctor_id>/<chamber_id>/<photo_id>.webp` — matches the chamber_photos CHECK constraint. */
export function buildChamberPhotoPath(doctorId: string, chamberId: string, photoId: string): string {
  return `${doctorId}/${chamberId}/${photoId}.webp`;
}

/** A WebP file starts with "RIFF", a 4-byte size, then "WEBP". */
export function looksLikeWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const tag = (from: number) => String.fromCharCode(bytes[from]!, bytes[from + 1]!, bytes[from + 2]!, bytes[from + 3]!);
  return tag(0) === 'RIFF' && tag(8) === 'WEBP';
}

/** Returns a Bengali error message, or null when the upload is acceptable. */
export function chamberPhotoProblem(input: { kind: unknown; size: number; head: Uint8Array }): string | null {
  if (!isChamberPhotoKind(input.kind)) return 'ছবির ধরন সঠিক নয়';
  if (input.size <= 0) return 'ফাইলটি খালি';
  if (input.size > CHAMBER_PHOTO_MAX_BYTES) return 'ছবি ৩০০ KB এর বেশি হতে পারবে না';
  if (!looksLikeWebp(input.head)) return 'শুধু WebP ছবি গ্রহণযোগ্য';
  return null;
}

const SEED_PATH = /^seed\/chambers\/[a-z0-9-]+\.svg$/;

/** Preview-data illustrations live in the web app's public folder, not in the storage bucket. */
export function isSeedPhotoPath(path: string): boolean {
  return SEED_PATH.test(path);
}

export function seedPhotoUrl(path: string, webOrigin = process.env.WEB_APP_URL || 'https://vytanexa-web.vercel.app'): string {
  return `${webOrigin.replace(/\/$/, '')}/${path}`;
}
