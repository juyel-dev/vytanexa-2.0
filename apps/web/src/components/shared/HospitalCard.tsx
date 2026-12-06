'use client';

import Link from 'next/link';
import Image from 'next/image';
import { MediaPlaceholder } from '@/components/shared/MediaPlaceholder';
import { humanizeKey } from '@/lib/text-format';
import { Phone, Navigation, Star } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useLocalizedField } from '@/lib/i18n-client';
import type { Json } from '@vytanexa/database';
import { FavoriteToggle } from './FavoriteToggle';

export type HospitalCardData = {
  id: string;
  slug: string;
  name_translations: Json;
  cover_image_url: string | null;
  type: string;
  has_emergency_dept: boolean;
  facility_tags: string[];
  phone: string;
  rating_avg: number;
  rating_count: number;
};

/**
 * Hospital Card — VYTANEXA-BLUEPRINT.md § S08 "Hospital List — Full
 * Variant". Full-width list card, distinct from S04's compact
 * horizontal TrendingHospitals card (different context, different
 * information density needed).
 *
 * `matchedTestLabel` (optional) — VYTANEXA-BLUEPRINT.md § S10 "Result
 * Card": "same card system as Hospital compact card (S08) with one
 * addition: a confirmation line showing which searched test is
 * available there." Additive prop, undefined by default, so existing
 * S06/S08 call sites are unaffected.
 */
export function HospitalCard({
  hospital,
  matchedTestLabel,
}: {
  hospital: HospitalCardData;
  matchedTestLabel?: string;
}) {
  const t = useT('hospital');
  const tc = useT('common');
  const localize = useLocalizedField();
  const name = localize(hospital.name_translations);
  // Static lookup tables indexed by a data-driven enum value (hospital.type,
  // facility_tags[]), not sentence-shaped UI copy with variables — next-intl's
  // `t.raw()` is typed for statically-known leaf keys only, so a runtime
  // object-key lookup needs the same kind of contained, documented cast used
  // for admin/nav-config.ts's dynamic keys (Phase 1). Real unknown values
  // (e.g. a new hospital.type the label sets haven't caught up with yet)
  // still degrade to the raw code, same as before this migration.
  const typeLabels = t.raw('type' as Parameters<typeof t.raw>[0]) as Record<string, string>;
  const facilityLabels = t.raw('facility' as Parameters<typeof t.raw>[0]) as Record<string, string>;

  return (
    <div className="mx-4 mb-3 block overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-card">
      <Link
        href={`/hospitals/${hospital.slug}`}
        className="relative block h-[160px] w-full bg-neutral-100"
        aria-label={name}
      >
        <MediaPlaceholder kind="hospital" />
        {hospital.cover_image_url && (
          <Image
            src={hospital.cover_image_url}
            alt={name}
            fill
            sizes="100vw"
            className="object-cover"
          />
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" aria-hidden="true" />
        <span className="absolute bottom-2 left-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
          {typeLabels[hospital.type] ?? hospital.type}
        </span>
        {hospital.rating_count > 0 && (
          <span className="absolute bottom-2 right-3 flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold text-neutral-800">
            <Star className="h-3 w-3 fill-accent-500 text-accent-500" />
            {hospital.rating_avg}
            <span className="font-normal text-neutral-500">({hospital.rating_count})</span>
          </span>
        )}
        {hospital.has_emergency_dept && (
          <span className="absolute right-2 top-2 rounded-full bg-emergency-600 px-2 py-1 text-[11px] font-semibold text-white">
            {t('emergencyDeptBadge')}
          </span>
        )}
        <div
          className="absolute left-2 top-2"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <FavoriteToggle
            entityType="hospital"
            entityId={hospital.id}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-sm"
          />
        </div>
      </Link>
      <div className="p-4">
        <Link href={`/hospitals/${hospital.slug}`}>
          <h3 className="text-[17px] font-bold leading-snug text-neutral-900">{name}</h3>
        </Link>
        {matchedTestLabel && (
          <p className="mt-1 text-[12px] font-medium text-life-600">
            {t('matchedTest', { label: matchedTestLabel })}
          </p>
        )}
        {hospital.facility_tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {hospital.facility_tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-600"
              >
                {facilityLabels[tag] ?? humanizeKey(tag)}
              </span>
            ))}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <a
            href={`tel:${hospital.phone}`}
            className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand-600 text-[13px] font-semibold text-white shadow-brand"
          >
            <Phone className="h-3.5 w-3.5" /> {tc('call')}
          </a>
          <Link
            href={`/hospitals/${hospital.slug}`}
            className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-neutral-200 text-[13px] font-semibold text-neutral-700"
          >
            <Navigation className="h-3.5 w-3.5" /> {tc('details')}
          </Link>
        </div>
      </div>
    </div>
  );
}
