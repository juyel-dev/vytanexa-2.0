'use client';

import Link from 'next/link';
import { initialsOf } from '@/lib/text-format';
import { Star, Phone } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import type { Json } from '@vytanexa/database';
import { useT } from '@vytanexa/i18n/client';
import { useLocalizedField } from '@/lib/i18n-client';
import { FavoriteToggle } from './FavoriteToggle';

export type DoctorCardData = {
  id: string;
  slug: string;
  name_translations: Json;
  photo_url: string | null;
  experience_years: number;
  rating_avg: number;
  rating_count: number;
  consultation_fee_min: number | null;
  consultation_fee_max: number | null;
  is_featured: boolean;
  whatsapp_number: string | null;
  categories: { name_translations: Json } | null;
};

/**
 * Doctor Card — VYTANEXA-BLUEPRINT.md § S06 "Doctor Card — Full
 * Variant" (pragmatic first implementation: this component is reused
 * across S04 Popular Doctors, and later S05/S06 results — some fields
 * from the full spec (live chamber availability chip, primary-chamber
 * location) are deferred until chambers are fetched alongside doctors
 * in the screens that need that; this version covers what's knowable
 * from the `doctors` table alone, which is everywhere this card is
 * used today).
 */
export function DoctorCard({ doctor }: { doctor: DoctorCardData }) {
  const t = useT('doctor');
  const tc = useT('common');
  const localize = useLocalizedField();
  const name = localize(doctor.name_translations);
  const specialty = doctor.categories
    ? localize(doctor.categories.name_translations)
    : '';
  const initials = initialsOf(name);
  const feeText =
    doctor.consultation_fee_min != null
      ? doctor.consultation_fee_max != null &&
        doctor.consultation_fee_max !== doctor.consultation_fee_min
        ? `₹${doctor.consultation_fee_min}-${doctor.consultation_fee_max}`
        : `₹${doctor.consultation_fee_min}`
      : null;

  return (
    <div className="relative mx-4 mb-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
      {doctor.is_featured && (
        <span className="absolute -top-2 right-3 rounded-full bg-brand-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
          PRO
        </span>
      )}
      <div className="absolute right-3 top-3 z-dropdown">
        <FavoriteToggle entityType="doctor" entityId={doctor.id} />
      </div>
      <div className="flex gap-3">
        <div className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full bg-brand-50 text-xl font-bold text-brand-600 ring-2 ring-brand-100">
          {doctor.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- avatar-sized, next/image overhead not worth it here
            <img
              src={doctor.photo_url}
              alt={name}
              className="h-full w-full rounded-full object-cover"
            />
          ) : (
            initials
          )}
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-life-600 text-[10px] text-white"
          >
            ✓
          </span>
        </div>
        <div className="min-w-0 flex-1 pr-8">
          <h3 className="truncate text-[17px] font-bold text-neutral-900">{name}</h3>
          {specialty && (
            <p className="text-[14px] font-medium text-brand-600">{specialty}</p>
          )}
          <p className="text-[13px] text-neutral-500">{t('experience', { years: doctor.experience_years })}</p>
          {doctor.rating_count > 0 && (
            <div className="mt-1 flex items-center gap-1">
              <Star className="h-3.5 w-3.5 fill-accent-500 text-accent-500" />
              <span className="text-[14px] font-bold text-neutral-800">
                {doctor.rating_avg}
              </span>
              <span className="text-[13px] text-neutral-500">
                ({t('reviewCount', { count: doctor.rating_count })})
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center gap-2 border-t border-neutral-100 pt-3">
        <div className="min-w-0 flex-1">
          {feeText ? (
            <>
              <p className="text-[11px] text-neutral-500">{t('cardFeeLabel')}</p>
              <p className="truncate text-[15px] font-bold text-neutral-900">{feeText}</p>
            </>
          ) : null}
        </div>
        {doctor.whatsapp_number && (
          <>
            <a
              href={`https://wa.me/${doctor.whatsapp_number}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-life-50 text-life-600"
            >
              <WhatsAppIcon className="h-5 w-5" />
            </a>
            {/* Card-level data only has whatsapp_number; real voice numbers live per chamber. Reused for tel: only when present. */}
            <a
              href={`tel:${doctor.whatsapp_number}`}
              aria-label={tc('call')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600"
            >
              <Phone className="h-[18px] w-[18px]" />
            </a>
          </>
        )}
        <Link
          href={`/doctors/${doctor.slug}`}
          className="flex h-10 items-center justify-center rounded-full bg-brand-600 px-5 text-[13px] font-semibold text-white shadow-brand"
        >
          {tc('details')}
        </Link>
      </div>
    </div>
  );
}
