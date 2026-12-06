'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { Json } from '@vytanexa/database';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { BTN_PRIMARY, FIELD, Field, Notice } from '@/components/auth/ui';
import {
  changesRegistration,
  diffProfile,
  draftFromProfile,
  EDIT_LOCALES,
  editErrorKey,
  validateDraft,
  type DoctorEditData,
  type EditErrorKey,
  type ProfileDraft,
} from '@/lib/doctor-edit';

type Option = { id: string; label: string };

export function ProfileEditor({ profile, specialties }: { profile: DoctorEditData; specialties: Option[] }) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromProfile(profile));
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<EditErrorKey | null>(null);
  const [saved, setSaved] = useState<'ok' | 'review' | null>(null);

  const changes = useMemo(() => diffProfile(profile, draft), [profile, draft]);
  const dirty = Object.keys(changes).length > 0;
  const warnsBadge = changesRegistration(changes) && profile.verification_status === 'verified' && !profile.registration_unverified;

  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    setSaved(null);
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = validateDraft(draft);
    if (invalid) {
      setErrorKey(invalid);
      return;
    }
    setBusy(true);
    setErrorKey(null);
    const { data, error } = await createClient().rpc('doctor_update_profile', { p_changes: changes as unknown as Json });
    setBusy(false);
    if (error) {
      setErrorKey(editErrorKey(error.message));
      return;
    }
    const review = Boolean((data as { needs_review?: boolean } | null)?.needs_review);
    setSaved(review ? 'review' : 'ok');
    router.refresh();
  };

  return (
    <form onSubmit={save} className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-4">
      <h1 className="text-[20px] font-bold text-neutral-900">{t('edit.title')}</h1>
      <p className="text-[13px] leading-5 text-neutral-500">{t('edit.reviewNote')}</p>

      {EDIT_LOCALES.map((l) => (
        <Field key={l} label={t('edit.nameIn', { language: t(`edit.langs.${l}`) })} htmlFor={`name-${l}`}>
          <input id={`name-${l}`} value={draft.names[l]} maxLength={120} onChange={(e) => set('names', { ...draft.names, [l]: e.target.value })} className={FIELD} />
        </Field>
      ))}

      <Field label={t('edit.category')} htmlFor="category">
        <select id="category" value={draft.categoryId} onChange={(e) => set('categoryId', e.target.value)} className={FIELD}>
          {!draft.categoryId && <option value="">{t('edit.choose')}</option>}
          {specialties.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label={t('edit.degree')} hint={t('edit.degreeHint')} htmlFor="degree">
        <input id="degree" value={draft.degree} onChange={(e) => set('degree', e.target.value)} className={FIELD} />
      </Field>
      <Field label={t('edit.experience')} htmlFor="experience">
        <input id="experience" inputMode="numeric" value={draft.experience} maxLength={2} onChange={(e) => set('experience', e.target.value)} className={FIELD} />
      </Field>
      <Field label={t('edit.spoken')} hint={t('edit.listHint')} htmlFor="languages">
        <input id="languages" value={draft.languages} onChange={(e) => set('languages', e.target.value)} className={FIELD} />
      </Field>
      <Field label={t('edit.expertise')} hint={t('edit.listHint')} htmlFor="expertise">
        <input id="expertise" value={draft.expertise} onChange={(e) => set('expertise', e.target.value)} className={FIELD} />
      </Field>
      <Field label={t('edit.conditions')} hint={t('edit.listHint')} htmlFor="conditions">
        <input id="conditions" value={draft.conditions} onChange={(e) => set('conditions', e.target.value)} className={FIELD} />
      </Field>

      {EDIT_LOCALES.map((l) => (
        <Field key={l} label={t('edit.bioIn', { language: t(`edit.langs.${l}`) })} hint={l === 'en' ? t('edit.bioHint') : undefined} htmlFor={`bio-${l}`}>
          <textarea
            id={`bio-${l}`}
            rows={4}
            maxLength={2000}
            value={draft.bios[l]}
            onChange={(e) => set('bios', { ...draft.bios, [l]: e.target.value })}
            className={`${FIELD} h-auto py-3`}
          />
        </Field>
      ))}

      <Field label={t('edit.whatsapp')} htmlFor="whatsapp">
        <input id="whatsapp" inputMode="tel" value={draft.whatsapp} maxLength={20} onChange={(e) => set('whatsapp', e.target.value)} className={FIELD} />
      </Field>

      <Field label={t('edit.registrationNo')} htmlFor="reg-no">
        <input id="reg-no" value={draft.registrationNo} maxLength={60} onChange={(e) => set('registrationNo', e.target.value)} className={FIELD} autoComplete="off" />
      </Field>
      <Field label={t('edit.council')} htmlFor="reg-council">
        <input id="reg-council" value={draft.registrationCouncil} maxLength={120} onChange={(e) => set('registrationCouncil', e.target.value)} className={FIELD} />
      </Field>
      {warnsBadge && <Notice tone="info">{t('edit.registrationWarning')}</Notice>}

      {errorKey && <Notice>{t(`editErrors.${errorKey}`)}</Notice>}
      {saved && <Notice tone="info">{saved === 'review' ? t('edit.savedReview') : t('edit.saved')}</Notice>}
      <button type="submit" disabled={busy || !dirty} className={BTN_PRIMARY}>
        {busy ? t('edit.saving') : dirty ? t('edit.save') : t('edit.nothingToSave')}
      </button>
    </form>
  );
}
