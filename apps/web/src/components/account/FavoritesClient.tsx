'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { useT } from '@vytanexa/i18n/client';
import { DoctorCard, type DoctorCardData } from '@/components/shared/DoctorCard';
import { HospitalCard, type HospitalCardData } from '@/components/shared/HospitalCard';

/**
 * Favorites — VYTANEXA-BLUEPRINT.md § S17 "Favorites": doctor/hospital
 * tabs with counts, full-variant cards (same `DoctorCard`/
 * `HospitalCard` used everywhere else — unfavoriting here works via
 * the exact same heart toggle, no separate "remove" affordance
 * needed). Empty state per spec: "এখনো কোনো পছন্দ যোগ করেননি" +
 * "ডাক্তার খুঁজুন →" CTA.
 */
export function FavoritesClient({
  doctors,
  hospitals,
}: {
  doctors: DoctorCardData[];
  hospitals: HospitalCardData[];
}) {
  const t = useT('account.favorites');
  const tNav = useT('nav');
  const [tab, setTab] = useState<'doctors' | 'hospitals'>(
    doctors.length === 0 && hospitals.length > 0 ? 'hospitals' : 'doctors'
  );

  if (doctors.length === 0 && hospitals.length === 0) {
    return (
      <EmptyState
        icon={Heart}
        title={t('emptyTitle')}
        action={<Link href="/doctors" className="inline-flex h-11 items-center rounded-full bg-brand-600 px-5 text-[14px] font-semibold text-white">{t('findDoctors')}</Link>}
      />
    );
  }

  return (
    <div className="pb-6">
      <div className="flex gap-2 px-4 py-3">
        <button
          aria-pressed={tab === 'doctors'}
          onClick={() => setTab('doctors')}
          className={`h-10 rounded-full px-4 text-[14px] font-semibold ${
            tab === 'doctors' ? 'bg-brand-600 text-white' : 'border border-neutral-200 text-neutral-700'
          }`}
        >
          {tNav('doctors')} ({doctors.length})
        </button>
        <button
          aria-pressed={tab === 'hospitals'}
          onClick={() => setTab('hospitals')}
          className={`h-10 rounded-full px-4 text-[14px] font-semibold ${
            tab === 'hospitals'
              ? 'bg-brand-600 text-white'
              : 'border border-neutral-200 text-neutral-700'
          }`}
        >
          {tNav('hospitals')} ({hospitals.length})
        </button>
      </div>

      {tab === 'doctors' ? (
        doctors.length === 0 ? (
          <p className="px-6 py-10 text-center text-[13px] text-neutral-400">
            {t('noDoctors')}
          </p>
        ) : (
          doctors.map((d) => <DoctorCard key={d.id} doctor={d} />)
        )
      ) : hospitals.length === 0 ? (
        <p className="px-6 py-10 text-center text-[13px] text-neutral-400">
          {t('noHospitals')}
        </p>
      ) : (
        hospitals.map((h) => <HospitalCard key={h.id} hospital={h} />)
      )}
    </div>
  );
}
