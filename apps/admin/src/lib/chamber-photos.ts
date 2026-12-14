/**
 * Chamber photos: shared rules for the admin photo URL endpoint and editor panel.
 * Spark-plan mode stores external HTTPS image URLs only (no Cloud Storage uploads).
 * TODO(storage): Restore WebP Storage uploads when upgraded to Firebase Blaze plan.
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

export function isHttpsImageUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function chamberPhotoUrlProblem(input: { kind: unknown; imageUrl: unknown }): string | null {
  if (!isChamberPhotoKind(input.kind)) return 'ছবির ধরন সঠিক নয়';
  if (!isHttpsImageUrl(input.imageUrl)) return 'ছবির সঠিক https:// লিংক দিন';
  return null;
}

/** `<doctor_id>/<chamber_id>/<photo_id>.webp` — kept for future Blaze Storage upgrade. */
export function buildChamberPhotoPath(doctorId: string, chamberId: string, photoId: string): string {
  return `${doctorId}/${chamberId}/${photoId}.webp`;
}

/** A WebP file starts with "RIFF", a 4-byte size, then "WEBP". */
export function looksLikeWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const tag = (from: number) => String.fromCharCode(bytes[from]!, bytes[from + 1]!, bytes[from + 2]!, bytes[from + 3]!);
  return tag(0) === 'RIFF' && tag(8) === 'WEBP';
}

export function chamberPhotoProblem(input: { kind: unknown; size: number; head: Uint8Array }): string | null {
  if (!isChamberPhotoKind(input.kind)) return 'ছবির ধরন সঠিক নয়';
  if (input.size <= 0) return 'ফাইলটি খালি';
  if (input.size > CHAMBER_PHOTO_MAX_BYTES) return 'ছবি ৩০০ KB এর বেশি হতে পারবে না';
  if (!looksLikeWebp(input.head)) return 'শুধু WebP ছবি গ্রহণযোগ্য';
  return null;
}

const SEED_PATH = /^seed\/chambers\/[a-z0-9-]+\.svg$/;

/** Preview-data illustrations live in the web app's public folder. */
export function isSeedPhotoPath(path: string): boolean {
  return SEED_PATH.test(path);
}

export function seedPhotoUrl(path: string, webOrigin = process.env.WEB_APP_URL || ''): string {
  return webOrigin ? `${webOrigin.replace(/\/$/, '')}/${path}` : `/${path}`;
}
