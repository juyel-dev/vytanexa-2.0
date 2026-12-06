'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Search, Star, X } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  matchesTestSearch,
  parseAliasInput,
  sortCatalog,
  suggestCanonicalKey,
  testName,
  MAX_ALIASES,
  MAX_DISPLAY_ORDER,
} from '@/lib/test-catalog';

export type TestRow = {
  id: string;
  canonical_key: string;
  name_translations: { bn?: string; en?: string; hi?: string } | null;
  aliases: string[];
  category: string | null;
  is_active: boolean;
  is_popular: boolean;
  display_order: number;
  updated_at: string;
};

type Filter = 'all' | 'active' | 'inactive' | 'popular';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'সব' },
  { key: 'active', label: 'সক্রিয়' },
  { key: 'inactive', label: 'নিষ্ক্রিয়' },
  { key: 'popular', label: 'জনপ্রিয়' },
];

const INPUT =
  'min-h-[44px] w-full rounded-md border border-admin-border px-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100';

async function send(url: string, method: 'POST' | 'PATCH', body: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) return { ok: false, error: 'সংযোগ পাওয়া যায়নি — আবার চেষ্টা করুন' };
  if (res.ok) return { ok: true };
  const data = await res.json().catch(() => null);
  return { ok: false, error: data?.error ?? 'সংরক্ষণ করা যায়নি' };
}

export function TestCatalogManager({ initialTests }: { initialTests: TestRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [modal, setModal] = useState<TestRow | null | undefined>(undefined); // undefined closed, null create
  const [retireTarget, setRetireTarget] = useState<TestRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const visible = useMemo(
    () =>
      sortCatalog(
        initialTests.filter((t) => {
          if (filter === 'active' && !t.is_active) return false;
          if (filter === 'inactive' && t.is_active) return false;
          if (filter === 'popular' && !(t.is_popular && t.is_active)) return false;
          return matchesTestSearch({ ...t, aliases: t.aliases ?? [] }, query);
        })
      ),
    [initialTests, filter, query]
  );

  const patch = async (t: TestRow, body: Record<string, unknown>, okMsg: string) => {
    setBusyId(t.id);
    const r = await send(`/api/admin/test-catalog/${t.id}`, 'PATCH', body);
    setBusyId(null);
    setRetireTarget(null);
    toast.push(r.ok ? okMsg : r.error, r.ok ? 'success' : 'error');
    router.refresh();
  };

  const counts = {
    total: initialTests.length,
    active: initialTests.filter((t) => t.is_active).length,
    popular: initialTests.filter((t) => t.is_active && t.is_popular).length,
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="টেস্ট খুঁজুন... (নাম / অ্যালিয়াস / key / ক্যাটাগরি)"
            aria-label="টেস্ট খুঁজুন"
            className="h-11 w-full rounded-lg border border-admin-border bg-white pl-9 pr-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <button onClick={() => setModal(null)} className="h-11 shrink-0 rounded-lg bg-brand-600 px-4 text-admin-body font-semibold text-white hover:bg-brand-700">
          + নতুন টেস্ট যোগ করুন
        </button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="অবস্থা অনুযায়ী ফিল্টার">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`min-h-[44px] rounded-lg px-4 text-admin-body font-medium ${
              filter === f.key ? 'bg-brand-600 text-white' : 'border border-admin-border bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-admin-border bg-white">
        {visible.length === 0 ? (
          <div className="px-6 py-10 text-center text-admin-body text-neutral-500">
            {initialTests.length === 0 ? 'ক্যাটালগে এখনো কোনো টেস্ট নেই।' : 'এই খোঁজ বা ফিল্টারের সাথে মিলে এমন কোনো টেস্ট নেই।'}
          </div>
        ) : (
          <ul className="divide-y divide-admin-border">
            {visible.map((t) => (
              <li key={t.id} className={`flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center ${!t.is_active ? 'bg-neutral-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-admin-body font-medium ${t.is_active ? 'text-neutral-900' : 'text-neutral-500'}`}>{testName(t)}</span>
                    {t.is_popular && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-medium text-amber-800">
                        <Star className="h-3 w-3" aria-hidden /> জনপ্রিয়
                      </span>
                    )}
                    {!t.is_active && <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-[12px] font-medium text-neutral-600">নিষ্ক্রিয়</span>}
                  </div>
                  <p className="truncate text-admin-small text-neutral-400">
                    {t.canonical_key}
                    {t.category ? ` · ${t.category}` : ''} · ক্রম {t.display_order}
                  </p>
                  {t.aliases?.length > 0 && <p className="truncate text-admin-small text-neutral-500">অ্যালিয়াস: {t.aliases.join(', ')}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    onClick={() => patch(t, { is_popular: !t.is_popular }, t.is_popular ? 'জনপ্রিয় তালিকা থেকে সরানো হয়েছে' : '⭐ জনপ্রিয় করা হয়েছে')}
                    disabled={busyId === t.id || !t.is_active}
                    aria-pressed={t.is_popular}
                    className="min-h-[44px] rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                  >
                    {t.is_popular ? 'জনপ্রিয় নয়' : 'জনপ্রিয় করুন'}
                  </button>
                  <button
                    onClick={() => setModal(t)}
                    disabled={busyId === t.id}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                  >
                    <Pencil className="h-4 w-4" aria-hidden /> সম্পাদনা
                  </button>
                  {t.is_active ? (
                    <button
                      onClick={() => setRetireTarget(t)}
                      disabled={busyId === t.id}
                      className="min-h-[44px] rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-emergency-600 hover:bg-emergency-50 disabled:opacity-50"
                    >
                      নিষ্ক্রিয় করুন
                    </button>
                  ) : (
                    <button
                      onClick={() => patch(t, { is_active: true }, '✅ টেস্টটি আবার চালু হয়েছে')}
                      disabled={busyId === t.id}
                      className="min-h-[44px] rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-life-700 hover:bg-life-50 disabled:opacity-50"
                    >
                      {busyId === t.id ? 'হচ্ছে...' : 'আবার চালু করুন'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-admin-small text-neutral-400">
        মোট {counts.total}টি · সক্রিয় {counts.active}টি · জনপ্রিয় (সক্রিয়) {counts.popular}টি। সাইটের জনপ্রিয় চিপ ক্রম অনুযায়ী দেখায়।
      </p>

      {modal !== undefined && (
        <TestModal
          test={modal}
          existingKeys={initialTests.map((t) => t.canonical_key)}
          onClose={() => setModal(undefined)}
          onSaved={() => {
            toast.push('সংরক্ষিত হয়েছে ✅', 'success');
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={!!retireTarget}
        title="টেস্টটি নিষ্ক্রিয় করবেন?"
        description={
          retireTarget
            ? `“${testName(retireTarget)}” খোঁজ, জনপ্রিয় চিপ ও হাসপাতালের ফর্মের তালিকা থেকে সরে যাবে। কিছু মুছবে না; হাসপাতালের আগের সংযোগ থেকে যাবে। পরে “আবার চালু করুন” দিয়ে ফেরানো যাবে।`
            : ''
        }
        confirmLabel="নিষ্ক্রিয় করুন"
        variant="danger"
        busy={busyId !== null && busyId === retireTarget?.id}
        onConfirm={() => retireTarget && patch(retireTarget, { is_active: false }, 'টেস্টটি নিষ্ক্রিয় করা হয়েছে')}
        onCancel={() => setRetireTarget(null)}
      />
    </div>
  );
}

function TestModal({
  test,
  existingKeys,
  onClose,
  onSaved,
}: {
  test: TestRow | null;
  existingKeys: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!test;
  const [bn, setBn] = useState(test?.name_translations?.bn ?? '');
  const [en, setEn] = useState(test?.name_translations?.en ?? '');
  const [hi, setHi] = useState(test?.name_translations?.hi ?? '');
  const [key, setKey] = useState(test?.canonical_key ?? '');
  const [keyTouched, setKeyTouched] = useState(false);
  const [aliasText, setAliasText] = useState((test?.aliases ?? []).join(', '));
  const [category, setCategory] = useState(test?.category ?? '');
  const [popular, setPopular] = useState(test?.is_popular ?? false);
  const [order, setOrder] = useState(String(test?.display_order ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aliases = parseAliasInput(aliasText);
  const keyClash = !isEdit && existingKeys.includes(key);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const orderNum = Number(order);
    if (!Number.isInteger(orderNum) || orderNum < 0 || orderNum > MAX_DISPLAY_ORDER) return setError(`ক্রম ০ থেকে ${MAX_DISPLAY_ORDER}-এর মধ্যে পূর্ণসংখ্যা হতে হবে`);
    if (aliases.length > MAX_ALIASES) return setError(`সর্বোচ্চ ${MAX_ALIASES}টি অ্যালিয়াস`);
    if (keyClash) return setError('এই canonical_key আগে থেকেই আছে');
    setBusy(true);
    setError(null);
    const base = { name_translations: { bn, en, hi }, aliases, category, is_popular: popular, display_order: orderNum };
    const r = isEdit
      ? await send(`/api/admin/test-catalog/${test!.id}`, 'PATCH', base)
      : await send('/api/admin/test-catalog', 'POST', { ...base, canonical_key: key });
    setBusy(false);
    if (!r.ok) return setError(r.error);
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
        aria-labelledby="test-modal-title"
        className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-admin-border bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-admin-border px-5 py-2">
          <h2 id="test-modal-title" className="text-admin-h2 text-neutral-900">{isEdit ? 'টেস্ট সম্পাদনা' : 'নতুন টেস্ট যোগ করুন'}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="বন্ধ করুন" className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-admin-border text-neutral-600 hover:bg-neutral-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-admin-h3 text-neutral-700">নাম</legend>
            <input
              value={bn}
              onChange={(e) => setBn(e.target.value)}
              required
              maxLength={200}
              placeholder="বাংলা নাম *"
              aria-label="নাম (বাংলা)"
              className={INPUT}
            />
            <input
              value={en}
              onChange={(e) => {
                setEn(e.target.value);
                if (!isEdit && !keyTouched) setKey(suggestCanonicalKey(e.target.value));
              }}
              maxLength={200}
              placeholder="English name"
              aria-label="Name (English)"
              className={INPUT}
            />
            <input value={hi} onChange={(e) => setHi(e.target.value)} maxLength={200} placeholder="हिन्दी नाम" aria-label="नाम (हिन्दी)" className={INPUT} />
          </fieldset>

          <label className="flex flex-col gap-1">
            <span className="text-admin-h3 text-neutral-700">canonical_key</span>
            <input
              value={key}
              onChange={(e) => {
                setKey(e.target.value.toLowerCase());
                setKeyTouched(true);
              }}
              disabled={isEdit}
              required
              maxLength={60}
              pattern="[a-z0-9_]{1,60}"
              placeholder="cbc, xray_chest"
              className={`${INPUT} disabled:bg-neutral-50 disabled:text-neutral-500`}
            />
            <span className="text-admin-small text-neutral-400">
              {isEdit ? 'পরিবর্তন করা যায় না — হাসপাতালের পরিষেবা এই key দিয়ে যুক্ত।' : 'a-z, 0-9, _ — তৈরির পর বদলানো যাবে না।'}
            </span>
            {keyClash && <span className="text-admin-small text-emergency-600">এই key আগে থেকেই আছে।</span>}
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-admin-h3 text-neutral-700">অ্যালিয়াস (খোঁজার বিকল্প নাম)</span>
            <textarea
              value={aliasText}
              onChange={(e) => setAliasText(e.target.value)}
              rows={3}
              placeholder="কমা বা নতুন লাইন দিয়ে আলাদা করুন: সিবিসি, CBC, blood count"
              className="w-full rounded-md border border-admin-border px-3 py-2 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
            />
            <span className={`text-admin-small ${aliases.length > MAX_ALIASES ? 'text-emergency-600' : 'text-neutral-400'}`}>
              {aliases.length}/{MAX_ALIASES}টি · ডুপ্লিকেট বাদ যাবে
            </span>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-admin-h3 text-neutral-700">ক্যাটাগরি</span>
              <input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={80} placeholder="যেমন: Blood, Radiology" className={INPUT} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-admin-h3 text-neutral-700">ক্রম</span>
              <input type="number" inputMode="numeric" min={0} max={MAX_DISPLAY_ORDER} value={order} onChange={(e) => setOrder(e.target.value)} className={INPUT} />
            </label>
          </div>

          <label className="flex min-h-[44px] items-center gap-3 text-admin-body text-neutral-800">
            <input type="checkbox" checked={popular} onChange={(e) => setPopular(e.target.checked)} className="h-5 w-5" />
            জনপ্রিয় টেস্ট (সাইটের চিপে দেখাবে)
          </label>

          {error && <p role="alert" className="rounded-md bg-emergency-50 px-3 py-2 text-admin-small text-emergency-700">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-admin-border px-5 py-3">
          <button type="button" onClick={onClose} disabled={busy} className="min-h-[44px] rounded-lg border border-admin-border bg-white px-4 text-admin-body text-neutral-700 hover:bg-neutral-50">
            বাতিল
          </button>
          <button type="submit" disabled={busy || keyClash} className="min-h-[44px] rounded-lg bg-brand-600 px-5 text-admin-body font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
            {busy ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
          </button>
        </div>
      </form>
    </div>
  );
}
