export type ChamberPhotoKind = 'signboard' | 'entrance' | 'inside';

export type ChamberPhoto = { id: string; kind: ChamberPhotoKind; url: string };

const KIND_ORDER: ChamberPhotoKind[] = ['signboard', 'entrance', 'inside'];

const SEED_PATH = /^seed\/chambers\/[a-z0-9-]+\.svg$/;

/**
 * Resolves chamber photo path to a display URL.
 * Spark-plan mode stores external `https://` URLs directly.
 * TODO(storage): Restore Firebase Storage bucket path resolution when upgraded to Blaze plan.
 */
export function chamberPhotoUrl(storagePath: string, _legacyBaseUrl?: string): string | null {
  if (SEED_PATH.test(storagePath)) return `/${storagePath}`;
  if (/^https:\/\/.+/i.test(storagePath.trim())) return storagePath.trim();
  return null;
}

/** Public photos in a fixed order (signboard first), dropping rows with an unexpected kind or invalid URL. */
export function toChamberPhotos(
  rows: { id: string; kind: string; storage_path: string }[] | null | undefined,
  legacyBaseUrl?: string
): ChamberPhoto[] {
  const out: ChamberPhoto[] = [];
  for (const row of rows ?? []) {
    if (!KIND_ORDER.includes(row.kind as ChamberPhotoKind)) continue;
    const url = chamberPhotoUrl(row.storage_path, legacyBaseUrl);
    if (url) out.push({ id: row.id, kind: row.kind as ChamberPhotoKind, url });
  }
  return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}
