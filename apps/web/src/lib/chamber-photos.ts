export type ChamberPhotoKind = 'signboard' | 'entrance' | 'inside';

export type ChamberPhoto = { id: string; kind: ChamberPhotoKind; url: string };

const KIND_ORDER: ChamberPhotoKind[] = ['signboard', 'entrance', 'inside'];
const BUCKET = 'chamber-photos';

const SEED_PATH = /^seed\/chambers\/[a-z0-9-]+\.svg$/;

export function chamberPhotoUrl(storagePath: string, baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  // Preview-data illustrations ship with the web app itself.
  if (SEED_PATH.test(storagePath)) return `/${storagePath}`;
  if (!baseUrl || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(storagePath)) return null;
  return `${baseUrl.replace(/\/$/, '')}/storage/v1/object/public/${BUCKET}/${storagePath}`;
}

/** Public photos in a fixed order (signboard first), dropping rows with an unexpected kind or path. */
export function toChamberPhotos(
  rows: { id: string; kind: string; storage_path: string }[] | null | undefined,
  baseUrl?: string
): ChamberPhoto[] {
  const out: ChamberPhoto[] = [];
  for (const row of rows ?? []) {
    if (!KIND_ORDER.includes(row.kind as ChamberPhotoKind)) continue;
    const url = chamberPhotoUrl(row.storage_path, baseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL);
    if (url) out.push({ id: row.id, kind: row.kind as ChamberPhotoKind, url });
  }
  return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}
