/**
 * Browser-side profile photo preparation: fixes orientation, crops to a centred square, scales to
 * `size` px and re-encodes as WebP under `maxBytes`. Drawing to a canvas also drops EXIF/GPS metadata.
 * Throws an Error whose message is one of PHOTO_ERRORS so the UI can show a translated text.
 */
export const PHOTO_ERRORS = ['notImage', 'unreadable', 'noWebp', 'tooLarge'] as const;
export type PhotoError = (typeof PHOTO_ERRORS)[number];

export function photoErrorOf(e: unknown): PhotoError | null {
  return e instanceof Error && (PHOTO_ERRORS as readonly string[]).includes(e.message) ? (e.message as PhotoError) : null;
}

export async function squareWebp(file: File, size = 640, maxBytes = 250 * 1024): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('notImage');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) throw new Error('unreadable');

  const side = Math.min(bitmap.width, bitmap.height);
  const sx = Math.floor((bitmap.width - side) / 2);
  const sy = Math.floor((bitmap.height - side) / 2);

  let edge = Math.min(size, side);
  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = edge;
    canvas.height = edge;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('unreadable');
    }
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, edge, edge);
    for (const quality of [0.85, 0.72, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob || blob.type !== 'image/webp') {
        bitmap.close();
        throw new Error('noWebp');
      }
      if (blob.size <= maxBytes) {
        bitmap.close();
        return blob;
      }
    }
    edge = Math.max(160, Math.round(edge * 0.8));
  }
  bitmap.close();
  throw new Error('tooLarge');
}
