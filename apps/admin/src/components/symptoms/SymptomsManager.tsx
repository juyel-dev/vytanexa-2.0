'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Search } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SymptomModal } from './SymptomModal';
import { categoryLabel, matchesSymptomSearch, symptomTitle } from '@/lib/symptoms';

export type CategoryOption = {
  id: string;
  slug: string;
  name_translations: unknown;
  is_active: boolean;
};

export type SymptomRow = {
  id: string;
  slug: string;
  title_translations: unknown;
  description_translations: unknown;
  cover_image_url: string | null;
  is_emergency: boolean;
  is_active: boolean;
  display_order: number;
  common_causes_translations: unknown;
  when_to_see_doctor_translations: unknown;
  updated_at: string;
  /** Linked specialties in display order. */
  category_ids: string[];
};

type StatusFilter = 'all' | 'active' | 'inactive' | 'emergency';

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'সব' },
  { key: 'active', label: 'সক্রিয়' },
  { key: 'inactive', label: 'নিষ্ক্রিয়' },
  { key: 'emergency', label: 'জরুরি' },
];

export function SymptomsManager({
  initialSymptoms,
  categories,
}: {
  initialSymptoms: SymptomRow[];
  categories: CategoryOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [modal, setModal] = useState<SymptomRow | null | undefined>(undefined); // undefined = closed, null = create
  const [deactivateTarget, setDeactivateTarget] = useState<SymptomRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const visible = useMemo(
    () =>
      initialSymptoms.filter((s) => {
        if (filter === 'active' && !s.is_active) return false;
        if (filter === 'inactive' && s.is_active) return false;
        if (filter === 'emergency' && !s.is_emergency) return false;
        return matchesSymptomSearch(s, query);
      }),
    [initialSymptoms, filter, query]
  );

  const setActive = async (s: SymptomRow, isActive: boolean) => {
    setBusyId(s.id);
    const res = await fetch(`/api/admin/symptoms/${s.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: isActive }),
    }).catch(() => null);
    setBusyId(null);
    setDeactivateTarget(null);
    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => null) : null;
      toast.push(data?.error ?? 'আপডেট করা যায়নি', 'error');
      router.refresh();
      return;
    }
    toast.push(isActive ? '✅ লক্ষণটি আবার চালু হয়েছে' : 'লক্ষণটি নিষ্ক্রিয় করা হয়েছে — সাইটে আর দেখাবে না', 'success');
    router.refresh();
  };

  const counts = {
    total: initialSymptoms.length,
    active: initialSymptoms.filter((s) => s.is_active).length,
    emergency: initialSymptoms.filter((s) => s.is_emergency && s.is_active).length,
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="লক্ষণ খুঁজুন... (বাংলা / English / हिन्दी / slug)"
            aria-label="লক্ষণ খুঁজুন"
            className="h-11 w-full rounded-lg border border-admin-border bg-white pl-9 pr-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <button
          onClick={() => setModal(null)}
          className="h-11 shrink-0 rounded-lg bg-brand-600 px-4 text-admin-body font-semibold text-white hover:bg-brand-700"
        >
          + নতুন লক্ষণ যোগ করুন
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
            {initialSymptoms.length === 0
              ? 'এখনো কোনো লক্ষণ যোগ করা হয়নি। “+ নতুন লক্ষণ যোগ করুন” দিয়ে শুরু করুন।'
              : 'এই খোঁজ বা ফিল্টারের সাথে মিলে এমন কোনো লক্ষণ নেই।'}
          </div>
        ) : (
          <ul className="divide-y divide-admin-border">
            {visible.map((s) => (
              <li key={s.id} className={`flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center ${!s.is_active ? 'bg-neutral-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-admin-body font-medium ${s.is_active ? 'text-neutral-900' : 'text-neutral-500'}`}>
                      {symptomTitle(s)}
                    </span>
                    {s.is_emergency && (
                      <span className="rounded-full bg-emergency-100 px-2 py-0.5 text-[12px] font-medium text-emergency-700">🚨 জরুরি</span>
                    )}
                    {!s.is_active && (
                      <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-[12px] font-medium text-neutral-600">নিষ্ক্রিয়</span>
                    )}
                  </div>
                  <p className="truncate text-admin-small text-neutral-400">
                    /{s.slug} · ক্রম {s.display_order}
                  </p>
                  {s.category_ids.length > 0 && (
                    <p className="mt-1 flex flex-wrap gap-1">
                      {s.category_ids.map((id) => {
                        const c = categoryById.get(id);
                        return (
                          <span key={id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[12px] text-neutral-600">
                            {c ? categoryLabel(c) : 'অজানা বিভাগ'}
                          </span>
                        );
                      })}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    onClick={() => setModal(s)}
                    disabled={busyId === s.id}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                  >
                    <Pencil className="h-4 w-4" aria-hidden /> সম্পাদনা
                  </button>
                  {s.is_active ? (
                    <button
                      onClick={() => setDeactivateTarget(s)}
                      disabled={busyId === s.id}
                      className="min-h-[44px] rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-emergency-600 hover:bg-emergency-50 disabled:opacity-50"
                    >
                      নিষ্ক্রিয় করুন
                    </button>
                  ) : (
                    <button
                      onClick={() => setActive(s, true)}
                      disabled={busyId === s.id}
                      className="min-h-[44px] rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-life-700 hover:bg-life-50 disabled:opacity-50"
                    >
                      {busyId === s.id ? 'হচ্ছে...' : 'আবার চালু করুন'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-admin-small text-neutral-400">
        মোট {counts.total}টি লক্ষণ · সক্রিয় {counts.active}টি · জরুরি (সক্রিয়) {counts.emergency}টি। সাইটের তালিকায় জরুরিগুলো আগে, তারপর ক্রম অনুযায়ী দেখায়।
      </p>

      {modal !== undefined && (
        <SymptomModal
          symptom={modal}
          categories={categories}
          onClose={() => setModal(undefined)}
          onSaved={() => {
            toast.push('সংরক্ষিত হয়েছে ✅', 'success');
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={!!deactivateTarget}
        title="লক্ষণটি নিষ্ক্রিয় করবেন?"
        description={
          deactivateTarget
            ? `“${symptomTitle(deactivateTarget)}” সাইটের লক্ষণ তালিকা ও বিস্তারিত পেজ থেকে সরে যাবে। কিছু মুছবে না — পরে “আবার চালু করুন” দিয়ে ফেরানো যাবে। (সাইটে পরিবর্তন দেখাতে কিছুটা সময় লাগতে পারে।)`
            : ''
        }
        confirmLabel="নিষ্ক্রিয় করুন"
        variant="danger"
        busy={busyId !== null && busyId === deactivateTarget?.id}
        onConfirm={() => deactivateTarget && setActive(deactivateTarget, false)}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
