/**
 * Browser-side photo preparation for chamber photos: fixes orientation, scales the long edge down and
 * re-encodes as WebP under the size cap. Drawing to a canvas also drops EXIF/GPS metadata.
 */
export async function resizeToWebp(file: File, maxEdge = 1200, maxBytes = 280 * 1024): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('এটি ছবি নয়');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) throw new Error('ছবিটি পড়া যায়নি');

  let edge = maxEdge;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ছবি প্রস্তুত করা যায়নি');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.82, 0.7, 0.58]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      // Browsers that cannot encode WebP silently return PNG.
      if (!blob || blob.type !== 'image/webp') throw new Error('এই ব্রাউজারে WebP তৈরি হচ্ছে না, Chrome ব্যবহার করুন');
      if (blob.size <= maxBytes) {
        bitmap.close();
        return blob;
      }
    }
    edge = Math.round(edge * 0.8);
  }
  bitmap.close();
  throw new Error('ছবি ছোট করা যায়নি, অন্য ছবি দিন');
}
