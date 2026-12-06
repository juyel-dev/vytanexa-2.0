'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Search } from 'lucide-react';
import { useLocalizedField } from '@/lib/i18n-client';
import { useT } from '@vytanexa/i18n/client';
import { EmptyState } from '@/components/shared/EmptyState';
import type { SymptomListItem } from '@/lib/queries/symptom-list';

/**
 * Symptoms List — keeps the full admin-managed list available for instant
 * client-side filtering. Emergency symptoms stay pinned above general groups.
 */
export function SymptomsListClient({ symptoms }: { symptoms: SymptomListItem[] }) {
  const [query, setQuery] = useState('');
  const localize = useLocalizedField();
  const t = useT('symptoms');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return symptoms;
    return symptoms.filter((s) =>
      localize(s.title_translations).toLowerCase().includes(q)
    );
  }, [symptoms, query, localize]);

  const emergency = filtered.filter((s) => s.is_emergency);
  const general = filtered.filter((s) => !s.is_emergency);

  const groups = useMemo(() => {
    const map = new Map<string, { label: string; items: SymptomListItem[] }>();
    for (const s of general) {
      const firstLink = [...s.symptom_categories].sort(
        (a, b) => a.display_order - b.display_order
      )[0];
      const key = firstLink?.categories?.id ?? 'other';
      const label = firstLink?.categories
        ? localize(firstLink.categories.name_translations)
        : t('otherCategory');
      const group = map.get(key) ?? { label, items: [] };
      group.items.push(s);
      map.set(key, group);
    }
    return [...map.values()];
  }, [general, localize, t]);

  return (
    <div className="pb-6">
      <div className="px-4 py-3">
        <div className="flex h-11 items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 shadow-card">
          <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            aria-label={t('searchPlaceholder')}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-neutral-400"
          />
        </div>
      </div>

      {emergency.length > 0 && (
        <section className="mx-4 mb-3 rounded-xl border border-emergency-600/20 bg-emergency-50 p-4">
          <h2 className="mb-3 text-[15px] font-bold text-emergency-700">
            {t('emergencySectionTitle')}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {emergency.map((s) => (
              <SymptomCard key={s.id} symptom={s} />
            ))}
          </div>
        </section>
      )}

      {groups.map((group) => (
        <section key={group.label} className="px-4 py-3">
          <h2 className="mb-3 text-[15px] font-bold text-neutral-800">{group.label}</h2>
          <div className="grid grid-cols-2 gap-3">
            {group.items.map((s) => (
              <SymptomCard key={s.id} symptom={s} />
            ))}
          </div>
        </section>
      ))}

      {filtered.length === 0 && (
        <div className="mx-4 mt-2 rounded-xl border border-neutral-200 bg-white shadow-card">
          <EmptyState icon={Search} title={t('noResults')} />
        </div>
      )}
    </div>
  );
}

function SymptomCard({ symptom }: { symptom: SymptomListItem }) {
  const localize = useLocalizedField();
  const title = localize(symptom.title_translations);
  return (
    <Link
      href={`/symptoms/${symptom.slug}`}
      aria-label={title}
      className={`relative block h-[116px] min-h-11 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 shadow-card transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 active:scale-[0.99] ${
        symptom.is_emergency ? 'ring-2 ring-emergency-600' : ''
      }`}
    >
      {symptom.cover_image_url && (
        <Image
          src={symptom.cover_image_url}
          alt=""
          fill
          sizes="50vw"
          className="object-cover"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
      {symptom.is_emergency && (
        <span aria-hidden="true" className="absolute left-2 top-2 text-sm">🚨</span>
      )}
      <span className="absolute bottom-2 left-2.5 right-2.5 text-[13px] font-semibold leading-snug text-white">
        {title}
      </span>
    </Link>
  );
}
