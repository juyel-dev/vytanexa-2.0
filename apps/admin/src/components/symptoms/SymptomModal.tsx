'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { autoSlug, slugify } from '@/lib/location-utils';
import {
  COVER_HOST_HINT,
  MAX_CATEGORY_LINKS,
  MAX_ITEMS,
  categoryLabel,
  coverImageProblem,
  emptyLocalized,
  itemsFromJson,
  localizedFromJson,
  type LocalizedText,
} from '@/lib/symptoms';
import type { CategoryOption, SymptomRow } from './SymptomsManager';

const INPUT =
  'min-h-[44px] w-full rounded-md border border-admin-border px-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100';
const ICON_BTN =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-admin-border bg-white text-neutral-600 hover:bg-neutral-50 disabled:opacity-30';

function ListEditor({
  label,
  hint,
  items,
  onChange,
}: {
  label: string;
  hint: string;
  items: LocalizedText[];
  onChange: (next: LocalizedText[]) => void;
}) {
  const update = (i: number, patch: Partial<LocalizedText>) =>
    onChange(items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-admin-h3 text-neutral-700">{label}</legend>
      <span className="text-admin-small text-neutral-400">{hint}</span>
      {items.map((it, i) => (
        <div key={i} className="flex items-start gap-2 rounded-lg border border-admin-border p-2">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <input value={it.bn} onChange={(e) => update(i, { bn: e.target.value })} placeholder="বাংলা" maxLength={500} aria-label={`${label} ${i + 1} (বাংলা)`} className={INPUT} />
            <input value={it.en} onChange={(e) => update(i, { en: e.target.value })} placeholder="English" maxLength={500} aria-label={`${label} ${i + 1} (English)`} className={INPUT} />
            <input value={it.hi} onChange={(e) => update(i, { hi: e.target.value })} placeholder="हिन्दी" maxLength={500} aria-label={`${label} ${i + 1} (हिन्दी)`} className={INPUT} />
          </div>
          <button type="button" onClick={() => onChange(items.filter((_, idx) => idx !== i))} className={ICON_BTN} aria-label={`${label} ${i + 1} সরান`}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, emptyLocalized()])}
        disabled={items.length >= MAX_ITEMS}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-dashed border-admin-border px-3 text-admin-small font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-40"
      >
        <Plus className="h-4 w-4" aria-hidden /> আইটেম যোগ করুন ({items.length}/{MAX_ITEMS})
      </button>
    </fieldset>
  );
}

export function SymptomModal({
  symptom,
  categories,
  onClose,
  onSaved,
}: {
  /** null = create. */
  symptom: SymptomRow | null;
  categories: CategoryOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!symptom;
  const [title, setTitle] = useState<LocalizedText>(() => localizedFromJson(symptom?.title_translations));
  const [description, setDescription] = useState<LocalizedText>(() => localizedFromJson(symptom?.description_translations));
  const [slug, setSlug] = useState(symptom?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [cover, setCover] = useState(symptom?.cover_image_url ?? '');
  const [isEmergency, setIsEmergency] = useState(symptom?.is_emergency ?? false);
  const [isActive, setIsActive] = useState(symptom?.is_active ?? true);
  const [order, setOrder] = useState(String(symptom?.display_order ?? 0));
  const [causes, setCauses] = useState<LocalizedText[]>(() => itemsFromJson(symptom?.common_causes_translations));
  const [doctorAdvice, setDoctorAdvice] = useState<LocalizedText[]>(() => itemsFromJson(symptom?.when_to_see_doctor_translations));
  const [linked, setLinked] = useState<string[]>(symptom?.category_ids ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  useEffect(() => {
    if (slugTouched) return;
    setSlug(autoSlug(title.bn, title.en));
  }, [title.bn, title.en, slugTouched]);

  const byId = new Map(categories.map((c) => [c.id, c]));
  const available = categories.filter((c) => !linked.includes(c.id));
  const coverProblem = cover.trim() ? coverImageProblem(cover) : null;
  const orderNum = Number(order);
  const orderValid = order.trim() !== '' && Number.isInteger(orderNum) && orderNum >= 0 && orderNum <= 100000;
  const canSave = !busy && title.bn.trim().length > 0 && !coverProblem && orderValid;

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= linked.length) return;
    const next = [...linked];
    [next[i], next[j]] = [next[j] as string, next[i] as string];
    setLinked(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    const payload = {
      title_translations: title,
      description_translations: description,
      slug: slug.trim() ? slugify(slug.trim()) : undefined,
      cover_image_url: cover.trim() || null,
      is_emergency: isEmergency,
      is_active: isActive,
      display_order: orderNum,
      common_causes_translations: causes,
      when_to_see_doctor_translations: doctorAdvice,
      category_ids: linked,
    };
    const res = await fetch(isEdit ? `/api/admin/symptoms/${symptom!.id}` : '/api/admin/symptoms', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => null) : null;
      setError(data?.error ?? (res ? 'সংরক্ষণ করা যায়নি' : 'নেটওয়ার্ক সমস্যা — আবার চেষ্টা করুন'));
      return;
    }
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[700] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-neutral-900/40 backdrop-blur-sm" aria-hidden onClick={() => !busy && onClose()} />
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="symptom-modal-title"
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-admin-border bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-admin-border px-5 py-2">
          <h2 id="symptom-modal-title" className="text-admin-h2 text-neutral-900">
            {isEdit ? 'লক্ষণ সম্পাদনা' : 'নতুন লক্ষণ যোগ করুন'}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} className={ICON_BTN} aria-label="বন্ধ করুন">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto px-5 py-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-admin-h3 text-neutral-700">শিরোনাম</legend>
            <input value={title.bn} onChange={(e) => setTitle({ ...title, bn: e.target.value })} required maxLength={200} placeholder="বাংলা শিরোনাম *  (যেমন: জ্বর)" aria-label="শিরোনাম (বাংলা)" className={INPUT} />
            <input value={title.en} onChange={(e) => setTitle({ ...title, en: e.target.value })} maxLength={200} placeholder="English title" aria-label="Title (English)" className={INPUT} />
            <input value={title.hi} onChange={(e) => setTitle({ ...title, hi: e.target.value })} maxLength={200} placeholder="हिन्दी शीर्षक" aria-label="शीर्षक (हिन्दी)" className={INPUT} />
            <span className="text-admin-small text-neutral-400">ফাঁকা ভাষার জায়গায় সাইট বাংলা শিরোনাম দেখাবে।</span>
          </fieldset>

          <label className="flex flex-col gap-1">
            <span className="text-admin-h3 text-neutral-700">স্লাগ (URL)</span>
            <input
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setSlugTouched(true);
              }}
              maxLength={80}
              placeholder="auto-generated"
              className={INPUT}
            />
            <span className="text-admin-small text-neutral-400">
              {isEdit ? '⚠️ স্লাগ বদলালে লক্ষণটির পুরনো লিংক আর কাজ করবে না।' : 'ফাঁকা রাখলে শিরোনাম থেকে স্বয়ংক্রিয়ভাবে তৈরি হবে।'}
            </span>
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-admin-h3 text-neutral-700">বিবরণ</legend>
            {(['bn', 'en', 'hi'] as const).map((l) => (
              <textarea
                key={l}
                value={description[l]}
                onChange={(e) => setDescription({ ...description, [l]: e.target.value })}
                rows={3}
                maxLength={5000}
                placeholder={l === 'bn' ? 'বাংলা বিবরণ' : l === 'en' ? 'English description' : 'हिन्दी विवरण'}
                aria-label={`বিবরণ (${l})`}
                className="w-full rounded-md border border-admin-border px-3 py-2 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            ))}
          </fieldset>

          <label className="flex flex-col gap-1">
            <span className="text-admin-h3 text-neutral-700">কভার ছবির URL</span>
            <input value={cover} onChange={(e) => setCover(e.target.value)} placeholder="https://..." inputMode="url" aria-invalid={!!coverProblem} className={INPUT} />
            {coverProblem ? (
              <span className="text-admin-small text-emergency-700">{coverProblem}</span>
            ) : (
              <span className="text-admin-small text-neutral-400">সাইট শুধু এই হোস্টগুলোর ছবি দেখাতে পারে: {COVER_HOST_HINT}</span>
            )}
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex min-h-[44px] items-center gap-3 text-admin-body text-neutral-700">
              <input type="checkbox" checked={isEmergency} onChange={(e) => setIsEmergency(e.target.checked)} className="h-5 w-5 rounded border-admin-border" />
              🚨 জরুরি লক্ষণ
            </label>
            <label className="flex min-h-[44px] items-center gap-3 text-admin-body text-neutral-700">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-5 w-5 rounded border-admin-border" />
              সক্রিয় (সাইটে দেখাবে)
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-admin-small text-neutral-600">ক্রম (ছোট সংখ্যা আগে)</span>
              <input value={order} onChange={(e) => setOrder(e.target.value)} inputMode="numeric" aria-invalid={!orderValid} className={INPUT} />
              {!orderValid && <span className="text-admin-small text-emergency-700">০ থেকে ১০০০০০ এর মধ্যে পূর্ণসংখ্যা দিন</span>}
            </label>
          </div>

          <ListEditor
            label="সাধারণ কারণ"
            hint="লক্ষণ পেজে “সাধারণ কারণ” তালিকা। ফাঁকা থাকলে সেকশনটি লুকানো থাকবে।"
            items={causes}
            onChange={setCauses}
          />
          <ListEditor
            label="কখন ডাক্তার দেখাবেন"
            hint="লক্ষণ পেজে “কখন ডাক্তার দেখাবেন” তালিকা। ফাঁকা থাকলে সেকশনটি লুকানো থাকবে।"
            items={doctorAdvice}
            onChange={setDoctorAdvice}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="text-admin-h3 text-neutral-700">সম্পর্কিত বিভাগ (বিশেষজ্ঞতা)</legend>
            <span className="text-admin-small text-neutral-400">
              সাইটে প্রথম বিভাগ দিয়ে গ্রুপ হয়, আর ডাক্তারের লিংক এই ক্রমে দেখায়। সর্বোচ্চ {MAX_CATEGORY_LINKS}টি।
            </span>
            {linked.length === 0 ? (
              <p className="rounded-md bg-neutral-50 px-3 py-2 text-admin-small text-neutral-500">কোনো বিভাগ যুক্ত নেই।</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {linked.map((id, i) => {
                  const c = byId.get(id);
                  return (
                    <li key={id} className="flex items-center gap-2 rounded-lg border border-admin-border p-2">
                      <span className="w-6 shrink-0 text-center text-admin-small text-neutral-400">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-admin-body text-neutral-800">
                        {c ? categoryLabel(c) : 'অজানা বিভাগ (মুছে ফেলা হয়ে থাকতে পারে)'}
                        {c && !c.is_active ? ' · নিষ্ক্রিয়' : ''}
                      </span>
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={ICON_BTN} aria-label="উপরে সরান">
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === linked.length - 1} className={ICON_BTN} aria-label="নিচে সরান">
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setLinked(linked.filter((x) => x !== id))} className={ICON_BTN} aria-label="সরান">
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
            {available.length > 0 && linked.length < MAX_CATEGORY_LINKS && (
              <div className="flex flex-wrap gap-2">
                {available.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setLinked([...linked, c.id])}
                    className="min-h-[44px] rounded-full border border-admin-border bg-white px-3 text-admin-small text-neutral-700 hover:bg-neutral-50"
                  >
                    + {categoryLabel(c)}
                    {!c.is_active ? ' (নিষ্ক্রিয়)' : ''}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          {error && (
            <p role="alert" className="rounded-md bg-emergency-50 px-3 py-2 text-admin-body text-emergency-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-admin-border px-5 py-3">
          <button type="button" onClick={onClose} disabled={busy} className="min-h-[44px] rounded-md border border-admin-border px-4 text-admin-body font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
            বাতিল
          </button>
          <button type="submit" disabled={!canSave} className="min-h-[44px] rounded-md bg-brand-600 px-5 text-admin-body font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
            {busy ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
          </button>
        </div>
      </form>
    </div>
  );
}
