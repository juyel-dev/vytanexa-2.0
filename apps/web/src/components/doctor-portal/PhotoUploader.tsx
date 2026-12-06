'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { Notice } from '@/components/auth/ui';
import { photoErrorOf, squareWebp } from '@/lib/image-resize';
import type { EditErrorKey } from '@/lib/doctor-edit';
import { editErrorKey } from '@/lib/doctor-edit';
import type { PhotoSubmission } from '@/lib/queries/doctor-edit';

type Props = { doctorId: string; photoUrl: string | null; name: string; latest: PhotoSubmission | null };

/** Profile photo: upload to the private bucket, register it, wait for admin approval. */
export function PhotoUploader({ doctorId, photoUrl, name, latest }: Props) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);

  const pending = latest?.status === 'pending' ? latest : null;
  const rejected = latest?.status === 'rejected' ? latest : null;

  useEffect(() => {
    if (!pending) {
      setPendingUrl(null);
      return;
    }
    let live = true;
    createClient()
      .storage.from('doctor-photo-submissions')
      .createSignedUrl(pending.storage_path, 3600)
      .then(({ data }) => {
        if (live) setPendingUrl(data?.signedUrl ?? null);
      });
    return () => {
      live = false;
    };
  }, [pending]);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErrorText(null);
    try {
      const blob = await squareWebp(file);
      const supabase = createClient();
      const path = `${doctorId}/${crypto.randomUUID()}.webp`;
      const up = await supabase.storage.from('doctor-photo-submissions').upload(path, blob, { contentType: 'image/webp', upsert: false });
      if (up.error) throw new Error('upload');
      const { error } = await supabase.rpc('doctor_submit_photo', { p_path: path });
      if (error) {
        setErrorText(t(photoRpcKey(editErrorKey(error.message), error.message)));
        return;
      }
      router.refresh();
    } catch (e) {
      const known = photoErrorOf(e);
      setErrorText(known ? t(`photo.errors.${known}`) : t('photo.errors.upload'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const shown = pendingUrl ?? photoUrl;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4">
      <div className="flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-100 text-[22px] font-bold text-neutral-500">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt={name} className="h-full w-full object-cover" />
          ) : (
            name.slice(0, 1).toUpperCase()
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-neutral-900">{t('photo.title')}</p>
          <p className="mt-0.5 text-[12px] leading-5 text-neutral-500">{pending ? t('photo.pending') : t('photo.hint')}</p>
        </div>
      </div>

      {rejected && (
        <div className="mt-3">
          <Notice>
            {t('photo.rejected')}
            {rejected.decision_note ? ` ${rejected.decision_note}` : ''}
          </Notice>
        </div>
      )}
      {errorText && (
        <div className="mt-3">
          <Notice>{errorText}</Notice>
        </div>
      )}

      <input ref={input} type="file" accept="image/*" className="sr-only" id="doctor-photo" onChange={(e) => onPick(e.target.files?.[0])} />
      <label
        htmlFor="doctor-photo"
        className={`mt-3 flex h-12 w-full cursor-pointer items-center justify-center rounded-lg border border-neutral-300 bg-white text-[15px] font-semibold text-neutral-800 active:bg-neutral-50 ${busy ? 'pointer-events-none opacity-40' : ''}`}
      >
        {busy ? t('photo.uploading') : pending ? t('photo.replace') : photoUrl ? t('photo.change') : t('photo.add')}
      </label>
    </section>
  );
}

function photoRpcKey(key: EditErrorKey, raw: string): 'photo.errors.tooMany' | 'photo.errors.upload' {
  return raw.trim() === 'too_many_photos' || key === 'tooManyChambers' ? 'photo.errors.tooMany' : 'photo.errors.upload';
}
