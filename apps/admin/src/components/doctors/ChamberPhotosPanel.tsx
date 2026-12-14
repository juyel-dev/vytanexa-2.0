'use client';

import { useCallback, useEffect, useState } from 'react';
import { ImagePlus, Trash2, Loader2 } from 'lucide-react';
import { CHAMBER_PHOTO_KINDS, CHAMBER_PHOTO_KIND_LABELS, type ChamberPhotoKind } from '@/lib/chamber-photos';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

type Photo = { id: string; kind: ChamberPhotoKind; url: string };

/**
 * Up to three photos per saved chamber (one per kind).
 * Spark-plan mode uses external HTTPS image URLs (no Cloud Storage file uploads).
 * TODO(storage): Restore file upload picker when upgraded to Firebase Blaze plan.
 */
export function ChamberPhotosPanel({ chamberId }: { chamberId: string }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busyKind, setBusyKind] = useState<ChamberPhotoKind | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [removing, setRemoving] = useState<Photo | null>(null);
  const [urlDrafts, setUrlDrafts] = useState<Partial<Record<ChamberPhotoKind, string>>>({});

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch(`/api/admin/chamber-photos?chamber_id=${chamberId}`, { cache: 'no-store' });
      const json = (await res.json().catch(() => ({}))) as { photos?: Photo[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? 'ছবি লোড করা যায়নি');
      setPhotos(json.photos ?? []);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'ছবি লোড করা যায়নি');
    }
  }, [chamberId]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveUrl = async (kind: ChamberPhotoKind) => {
    const imageUrl = (urlDrafts[kind] ?? '').trim();
    if (!/^https:\/\/.+/i.test(imageUrl)) {
      setMessage({ tone: 'error', text: 'সঠিক https:// ছবির লিংক দিন' });
      return;
    }
    setBusyKind(kind);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/chamber-photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chamber_id: chamberId, kind, image_url: imageUrl }),
      });
      const json = (await res.json().catch(() => ({}))) as { photo?: Photo; error?: string };
      if (!res.ok || !json.photo) throw new Error(json.error ?? 'ছবি সংরক্ষণ করা যায়নি');
      setPhotos((prev) => [...(prev ?? []).filter((p) => p.kind !== kind), json.photo!]);
      setUrlDrafts((prev) => ({ ...prev, [kind]: '' }));
      setMessage({ tone: 'ok', text: 'ছবি সংরক্ষিত হয়েছে' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'ছবি সংরক্ষণ করা যায়নি' });
    } finally {
      setBusyKind(null);
    }
  };

  const remove = async (photo: Photo) => {
    setBusyKind(photo.kind);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/chamber-photos/${photo.id}`, { method: 'DELETE' });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? 'ছবি মুছতে পারা যায়নি');
      setPhotos((prev) => (prev ?? []).filter((p) => p.id !== photo.id));
      setMessage({ tone: 'ok', text: 'ছবি মুছে ফেলা হয়েছে' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'ছবি মুছতে পারা যায়নি' });
    } finally {
      setBusyKind(null);
      setRemoving(null);
    }
  };

  return (
    <div className="mt-4 rounded-lg border border-admin-border bg-neutral-50 p-3">
      <h5 className="text-admin-body font-semibold text-neutral-900">চেম্বারের ছবি (সর্বোচ্চ ৩টি)</h5>
      <p className="mt-0.5 text-admin-small text-neutral-500">
        বাহ্যিক HTTPS ছবির লিংক দিন — সংরক্ষণের সাথে সাথেই প্রদর্শিত হবে। মানুষের মুখ বা রোগীর ছবি দেবেন না।
      </p>

      {loadError && (
        <p className="mt-2 text-admin-small text-emergency-600">
          {loadError}{' '}
          <button type="button" onClick={() => void load()} className="min-h-[44px] underline">আবার চেষ্টা করুন</button>
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {CHAMBER_PHOTO_KINDS.map((kind) => {
          const photo = photos?.find((p) => p.kind === kind);
          const label = CHAMBER_PHOTO_KIND_LABELS[kind];
          const busy = busyKind === kind;
          return (
            <div key={kind} className="flex flex-col gap-2 rounded-md border border-admin-border bg-white p-2">
              <div>
                <p className="text-admin-small font-medium text-neutral-800">{label.title}</p>
                <p className="text-[11px] text-neutral-500">{label.hint}</p>
              </div>
              <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded bg-neutral-100">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo.url} alt={label.title} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-admin-small text-neutral-400">{photos === null && !loadError ? 'লোড হচ্ছে…' : 'ছবি নেই'}</span>
                )}
              </div>
              <input
                type="url"
                value={urlDrafts[kind] ?? ''}
                onChange={(e) => setUrlDrafts((prev) => ({ ...prev, [kind]: e.target.value }))}
                placeholder="https://..."
                disabled={busyKind !== null || photos === null}
                className="h-9 rounded-md border border-admin-border px-2 text-admin-small outline-none focus:border-brand-600"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyKind !== null || photos === null || !(urlDrafts[kind] ?? '').trim()}
                  onClick={() => void saveUrl(kind)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-admin-border bg-white px-2 text-admin-small font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                  {photo ? 'বদলান' : 'যোগ করুন'}
                </button>
                {photo && (
                  <button
                    type="button"
                    disabled={busyKind !== null}
                    onClick={() => setRemoving(photo)}
                    aria-label={`${label.title} মুছুন`}
                    className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-md border border-admin-border bg-white text-emergency-600 hover:bg-emergency-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {message && (
        <p role="status" className={`mt-2 text-admin-small ${message.tone === 'ok' ? 'text-life-700' : 'text-emergency-600'}`}>
          {message.text}
        </p>
      )}

      <ConfirmDialog
        open={removing !== null}
        title="ছবি মুছবেন?"
        description="ছবিটি পাবলিক পেজ থেকেও সরে যাবে। এটি ফেরানো যাবে না।"
        confirmLabel="মুছুন"
        variant="danger"
        busy={busyKind !== null}
        onConfirm={() => {
          if (removing) void remove(removing);
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
