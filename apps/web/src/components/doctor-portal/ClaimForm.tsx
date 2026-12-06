'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { BTN_PRIMARY, FIELD, Field, Notice } from '@/components/auth/ui';
import { type PortalErrorKey, DOCTOR_TERMS_VERSION, portalErrorKey, REGISTRATION_MIN } from '@/lib/doctor-portal';

export function ClaimForm({ doctorId, doctorName }: { doctorId: string; doctorName: string }) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const [registration, setRegistration] = useState('');
  const [note, setNote] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<PortalErrorKey | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registration.trim().length < REGISTRATION_MIN) {
      setErrorKey('registrationRequired');
      return;
    }
    setBusy(true);
    setErrorKey(null);
    const { error } = await createClient().rpc('request_doctor_claim', {
      p_doctor_id: doctorId,
      p_registration_no: registration.trim(),
      p_note: note.trim(),
      p_consent_version: DOCTOR_TERMS_VERSION,
    });
    setBusy(false);
    if (error) {
      setErrorKey(portalErrorKey(error.message));
      return;
    }
    router.replace('/doctor');
    router.refresh();
  };

  const legal = (chunks: React.ReactNode, href: string) => (
    <Link href={href} className="underline underline-offset-2">
      {chunks}
    </Link>
  );

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 py-8">
      <div>
        <h1 className="text-[20px] font-bold text-neutral-900">{t('claim.title')}</h1>
        <p className="mt-1 text-[14px] font-semibold text-neutral-800">{t('claim.profile', { name: doctorName })}</p>
        <p className="mt-2 text-[14px] leading-6 text-neutral-600">{t('claim.intro')}</p>
      </div>
      <Field label={t('claim.registration')} hint={t('claim.registrationHint')} htmlFor="claim-registration">
        <input
          id="claim-registration"
          value={registration}
          onChange={(e) => setRegistration(e.target.value)}
          maxLength={60}
          className={FIELD}
          autoComplete="off"
        />
      </Field>
      <Field label={t('claim.note')} htmlFor="claim-note">
        <textarea
          id="claim-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          rows={3}
          className={`${FIELD} h-auto py-3`}
        />
      </Field>
      <label className="flex items-start gap-3 text-[13px] leading-5 text-neutral-700">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" />
        <span>
          {t.rich('claim.consent', {
            terms: (c) => legal(c, '/page/terms'),
            privacy: (c) => legal(c, '/page/privacy'),
          })}
        </span>
      </label>
      {errorKey && <Notice>{t(`errors.${errorKey}`)}</Notice>}
      <button type="submit" disabled={!agreed || busy} className={BTN_PRIMARY}>
        {busy ? t('claim.submitting') : t('claim.submit')}
      </button>
    </form>
  );
}
