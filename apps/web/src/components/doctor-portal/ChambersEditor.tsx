'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Json } from '@vytanexa/database';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { BTN_PRIMARY, FIELD, Field, Notice } from '@/components/auth/ui';
import {
  chamberPayload,
  DAYS,
  draftFromChamber,
  editErrorKey,
  emptyChamberDraft,
  validateChamber,
  type ChamberDraft,
  type ChamberEditData,
  type Day,
  type EditErrorKey,
} from '@/lib/doctor-edit';

type Option = { id: string; label: string };
type Editing = { id: string | null; draft: ChamberDraft };

export function ChambersEditor({ chambers, areas }: { chambers: ChamberEditData[]; areas: Option[] }) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<EditErrorKey | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const areaLabel = (id: string) => areas.find((a) => a.id === id)?.label ?? '';

  const setField = <K extends keyof ChamberDraft>(key: K, value: ChamberDraft[K]) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, [key]: value } } : e));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const invalid = validateChamber(editing.draft);
    if (invalid) {
      setErrorKey(invalid);
      return;
    }
    setBusy(true);
    setErrorKey(null);
    const { error } = await createClient().rpc('doctor_save_chamber', {
      p_chamber_id: editing.id,
      p_data: chamberPayload(editing.draft) as unknown as Json,
    });
    setBusy(false);
    if (error) {
      setErrorKey(editErrorKey(error.message));
      return;
    }
    setEditing(null);
    setNote(t('chambers.saved'));
    router.refresh();
  };

  const remove = async (id: string) => {
    setBusy(true);
    setErrorKey(null);
    const { error } = await createClient().rpc('doctor_delete_chamber', { p_chamber_id: id });
    setBusy(false);
    setConfirmId(null);
    if (error) {
      setErrorKey(editErrorKey(error.message));
      return;
    }
    setNote(t('chambers.deleted'));
    router.refresh();
  };

  if (editing) {
    const d = editing.draft;
    return (
      <form onSubmit={save} className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-4">
        <h1 className="text-[20px] font-bold text-neutral-900">{editing.id ? t('chambers.edit') : t('chambers.add')}</h1>
        <Field label={t('chambers.name')} htmlFor="ch-name">
          <input id="ch-name" value={d.name} maxLength={120} onChange={(e) => setField('name', e.target.value)} className={FIELD} />
        </Field>
        <Field label={t('chambers.location')} htmlFor="ch-location">
          <select id="ch-location" value={d.locationId} onChange={(e) => setField('locationId', e.target.value)} className={FIELD}>
            <option value="">{t('edit.choose')}</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('chambers.address')} htmlFor="ch-address">
          <textarea id="ch-address" rows={2} maxLength={300} value={d.address} onChange={(e) => setField('address', e.target.value)} className={`${FIELD} h-auto py-3`} />
        </Field>
        <Field label={t('chambers.phone')} htmlFor="ch-phone">
          <input id="ch-phone" inputMode="tel" value={d.phone} maxLength={20} onChange={(e) => setField('phone', e.target.value)} className={FIELD} />
        </Field>
        <Field label={t('chambers.whatsapp')} htmlFor="ch-wa">
          <input id="ch-wa" inputMode="tel" value={d.whatsapp} maxLength={20} onChange={(e) => setField('whatsapp', e.target.value)} className={FIELD} />
        </Field>
        <Field label={t('chambers.fee')} htmlFor="ch-fee">
          <input id="ch-fee" inputMode="decimal" value={d.fee} maxLength={9} onChange={(e) => setField('fee', e.target.value)} className={FIELD} />
        </Field>
        <Field label={t('chambers.mapLink')} hint={t('chambers.mapLinkHint')} htmlFor="ch-map">
          <input id="ch-map" inputMode="url" value={d.mapLink} maxLength={500} onChange={(e) => setField('mapLink', e.target.value)} className={FIELD} />
        </Field>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1.5 text-[13px] font-semibold text-neutral-700">{t('chambers.timing')}</legend>
          {d.slots.map((s, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
              <select
                aria-label={t('chambers.day')}
                value={s.day}
                onChange={(e) => setField('slots', d.slots.map((x, j) => (j === i ? { ...x, day: e.target.value as Day } : x)))}
                className={`${FIELD} px-2`}
              >
                {DAYS.map((day) => (
                  <option key={day} value={day}>
                    {t(`days.${day}`)}
                  </option>
                ))}
              </select>
              <input
                type="time"
                aria-label={t('chambers.opens')}
                value={s.open}
                onChange={(e) => setField('slots', d.slots.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))}
                className={`${FIELD} px-2`}
              />
              <input
                type="time"
                aria-label={t('chambers.closes')}
                value={s.close}
                onChange={(e) => setField('slots', d.slots.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))}
                className={`${FIELD} px-2`}
              />
              <button
                type="button"
                onClick={() => setField('slots', d.slots.filter((_, j) => j !== i))}
                className="h-12 rounded-lg px-2 text-[13px] font-semibold text-emergency-600"
              >
                {t('chambers.removeSlot')}
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={d.slots.length >= 14}
            onClick={() => setField('slots', [...d.slots, { day: 'mon', open: '17:00', close: '20:00' }])}
            className="flex h-11 items-center justify-center rounded-lg border border-neutral-300 bg-white text-[14px] font-semibold text-neutral-800 disabled:opacity-40"
          >
            {t('chambers.addSlot')}
          </button>
        </fieldset>

        <label className="flex items-center gap-3 text-[14px] text-neutral-800">
          <input type="checkbox" checked={d.isPrimary} onChange={(e) => setField('isPrimary', e.target.checked)} className="h-5 w-5 accent-brand-600" />
          {t('chambers.primary')}
        </label>
        <label className="flex items-center gap-3 text-[14px] text-neutral-800">
          <input type="checkbox" checked={d.isActive} onChange={(e) => setField('isActive', e.target.checked)} className="h-5 w-5 accent-brand-600" />
          {t('chambers.active')}
        </label>

        {errorKey && <Notice>{t(`editErrors.${errorKey}`)}</Notice>}
        <button type="submit" disabled={busy} className={BTN_PRIMARY}>
          {busy ? t('chambers.saving') : t('chambers.save')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setEditing(null);
            setErrorKey(null);
          }}
          className="h-12 rounded-lg border border-neutral-300 bg-white text-[15px] font-semibold text-neutral-800"
        >
          {t('chambers.cancel')}
        </button>
      </form>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-4">
      <h1 className="text-[20px] font-bold text-neutral-900">{t('chambers.title')}</h1>
      {note && <Notice tone="info">{note}</Notice>}
      {errorKey && <Notice>{t(`editErrors.${errorKey}`)}</Notice>}
      {chambers.length === 0 && <p className="text-[14px] leading-6 text-neutral-600">{t('chambers.empty')}</p>}

      {chambers.map((c) => (
        <section key={c.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[15px] font-semibold text-neutral-900">{c.chamber_name}</p>
            {c.is_primary && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">{t('chambers.mainTag')}</span>}
            {!c.is_active && <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">{t('chambers.hiddenTag')}</span>}
          </div>
          <p className="mt-1 text-[13px] text-neutral-600">
            {c.address_line}
            {areaLabel(c.location_id) ? `, ${areaLabel(c.location_id)}` : ''}
          </p>
          <p className="mt-1 text-[13px] text-neutral-500">
            {c.consultation_fee !== null ? t('chambers.fee_short', { fee: c.consultation_fee }) : null}
            {c.consultation_fee !== null && ' · '}
            {c.schedule && c.schedule.length > 0
              ? c.schedule.map((s) => `${t(`days.${s.day}`).slice(0, 3)} ${s.open}-${s.close}`).join(', ')
              : t('chambers.noTiming')}
          </p>

          {confirmId === c.id ? (
            <div className="mt-3 rounded-xl bg-neutral-50 p-3">
              <p className="text-[14px] font-semibold text-neutral-900">{t('chambers.deleteTitle')}</p>
              <p className="mt-1 text-[13px] text-neutral-600">{t('chambers.deleteBody')}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy} onClick={() => remove(c.id)} className="h-11 flex-1 rounded-lg bg-emergency-600 text-[14px] font-semibold text-white disabled:opacity-40">
                  {t('chambers.confirmDelete')}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirmId(null)} className="h-11 flex-1 rounded-lg border border-neutral-300 bg-white text-[14px] font-semibold text-neutral-800">
                  {t('chambers.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setNote(null);
                  setErrorKey(null);
                  setEditing({ id: c.id, draft: draftFromChamber(c) });
                }}
                className="h-11 flex-1 rounded-lg border border-neutral-300 bg-white text-[14px] font-semibold text-neutral-800"
              >
                {t('chambers.edit')}
              </button>
              <button type="button" onClick={() => setConfirmId(c.id)} className="h-11 flex-1 rounded-lg border border-neutral-300 bg-white text-[14px] font-semibold text-emergency-600">
                {t('chambers.delete')}
              </button>
            </div>
          )}
        </section>
      ))}

      <button
        type="button"
        onClick={() => {
          setNote(null);
          setErrorKey(null);
          setEditing({ id: null, draft: emptyChamberDraft(chambers.length === 0) });
        }}
        className={BTN_PRIMARY}
      >
        {t('chambers.add')}
      </button>
    </div>
  );
}
