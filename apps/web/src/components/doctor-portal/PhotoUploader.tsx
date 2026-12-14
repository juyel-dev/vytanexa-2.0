'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { BTN_PRIMARY, FIELD, Notice } from '@/components/auth/ui';
import type { EditErrorKey } from '@/lib/doctor-edit';
import { editErrorKey } from '@/lib/doctor-edit';
import type { PhotoSubmission } from '@/lib/queries/doctor-edit';

type Props = { doctorId: string; photoUrl: string | null; name: string; latest: PhotoSubmission | null };

/**
 * Profile photo (Spark-free mode): accepts an external HTTPS image URL
 * and submits it for admin approval without Firebase Storage uploads.
 * TODO(storage): Restore file upload via Firebase Storage when upgraded to Blaze plan.
 */
export function PhotoUploader({ photoUrl, name, latest }: Props) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const pending = latest?.status === 'pending' ? latest : null;
  const rejected = latest?.status === 'rejected' ? latest : null;
  const pendingUrl = pending?.storage_path && /^https:\/\//i.test(pending.storage_path) ? pending.storage_path : null;

  const onSubmitUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!/^https:\/\/.+/i.test(trimmed)) {
      setErrorText(t('photo.errors.notImage'));
      return;
    }
    setBusy(true);
    setErrorText(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('doctor_submit_photo', { p_path: trimmed });
      if (error) {
        setErrorText(t(photoRpcKey(editErrorKey(error.message), error.message)));
        return;
      }
      setUrlInput('');
      router.refresh();
    } catch {
      setErrorText(t('photo.errors.upload'));
    } finally {
      setBusy(false);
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

      <form onSubmit={onSubmitUrl} className="mt-3 flex flex-col gap-2">
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="https://example.com/doctor-photo.jpg"
          className={FIELD}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !urlInput.trim()} className={BTN_PRIMARY}>
          {busy ? t('photo.uploading') : pending ? t('photo.replace') : photoUrl ? t('photo.change') : t('photo.add')}
        </button>
      </form>
    </section>
  );
}

function photoRpcKey(key: EditErrorKey, raw: string): 'photo.errors.tooMany' | 'photo.errors.upload' {
  return raw.trim() === 'too_many_photos' || key === 'tooManyChambers' ? 'photo.errors.tooMany' : 'photo.errors.upload';
}
