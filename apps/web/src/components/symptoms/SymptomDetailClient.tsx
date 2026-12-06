'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, Share2, AlertTriangle, Info } from 'lucide-react';
import { useLocalizedField, useLocalizedArray } from '@/lib/i18n-client';
import { useT } from '@vytanexa/i18n/client';
import type { SymptomDetail } from '@/lib/queries/symptom-detail';
import { ShareSheet } from '@/components/shared/ShareSheet';

function track(event_type: string, symptomId: string, metadata?: Record<string, unknown>) {
  fetch('/api/analytics', {
    method: 'POST',
    body: JSON.stringify({ event_type, entity_type: 'symptom', entity_id: symptomId, metadata }),
    keepalive: true,
  }).catch(() => {});
}

type SpecialtyLink = SymptomDetail['symptom_categories'][number];

/**
 * Symptom Detail — content comes only from the existing admin-managed fields.
 * The information-only disclaimer is always visible; emergency guidance is
 * shown for records explicitly marked as emergency symptoms.
 */
export function SymptomDetailClient({
  symptom,
  doctorCounts,
  pageUrl,
}: {
  symptom: SymptomDetail;
  doctorCounts: Map<string, number | null>;
  pageUrl: string;
}) {
  const localize = useLocalizedField();
  const localizeArray = useLocalizedArray();
  const t = useT('symptoms');
  const tCommon = useT('common');
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    track('symptom_view', symptom.id, { is_emergency: symptom.is_emergency });
  }, [symptom.id, symptom.is_emergency]);

  const title = localize(symptom.title_translations);
  const description = localize(symptom.description_translations);
  const commonCauses = localizeArray(symptom.common_causes_translations);
  const whenToSeeDoctor = localizeArray(symptom.when_to_see_doctor_translations);
  const specialties = [...symptom.symptom_categories]
    .filter((l): l is SpecialtyLink & { categories: NonNullable<SpecialtyLink['categories']> } =>
      l.categories !== null
    )
    .sort((a, b) => a.display_order - b.display_order);

  return (
    <div className="pb-6">
      <div className="sticky top-0 z-topbar flex h-topbar items-center justify-between border-b border-neutral-100 bg-white px-2">
        <Link
          href="/symptoms"
          className="flex h-11 w-11 items-center justify-center text-neutral-700"
          aria-label={tCommon('goBack')}
        >
          <ChevronLeft className="h-6 w-6" />
        </Link>
        <h1 className="flex-1 truncate text-center text-[17px] font-semibold text-neutral-900">
          {title}
        </h1>
        <button
          onClick={() => setShareOpen(true)}
          className="flex h-11 w-11 items-center justify-center text-neutral-700"
          aria-label={t('shareAriaLabel')}
        >
          <Share2 className="h-5 w-5" />
        </button>
      </div>

      {symptom.cover_image_url && (
        <div className="relative h-[200px] w-full bg-neutral-100">
          <Image src={symptom.cover_image_url} alt={title} fill className="object-cover" />
        </div>
      )}

      {symptom.is_emergency && (
        <section
          aria-labelledby="symptom-emergency-heading"
          className="mx-4 mt-4 rounded-xl border border-emergency-600/20 border-l-4 border-l-emergency-600 bg-emergency-50 p-4 shadow-card"
        >
          <div className="mb-1.5 flex items-center gap-2">
            <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0 text-emergency-600" />
            <h2 id="symptom-emergency-heading" className="text-[14px] font-bold text-emergency-700">
              {t('emergencyWarningTitle')}
            </h2>
          </div>
          <p className="mb-3 text-[13px] leading-relaxed text-emergency-700">
            {t('emergencyWarningBody')}
          </p>
          <div className="mb-2 grid grid-cols-2 gap-2">
            {['108', '112'].map((number) => (
              <a
                key={number}
                href={`tel:${number}`}
                onClick={() => track('emergency_call_click', symptom.id, { number })}
                className="flex min-h-11 items-center justify-center rounded-md border-2 border-emergency-600 bg-white px-2 text-[14px] font-bold text-emergency-700"
              >
                {t('emergencyCallCta', { number })}
              </a>
            ))}
          </div>
          <Link
            href="/emergency"
            className="flex min-h-11 items-center justify-center rounded-md bg-emergency-600 px-3 text-[14px] font-semibold text-white"
          >
            {t('emergencyServicesCta')}
          </Link>
        </section>
      )}

      <div className="mx-4 mt-4 flex items-start gap-2.5 rounded-xl border border-brand-600/20 bg-brand-50 p-3.5 text-brand-700">
        <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="text-[12px] leading-relaxed">{t('informationOnlyDisclaimer')}</p>
      </div>

      {description && (
        <section className="mx-4 mt-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
          <h2 className="mb-2 text-[15px] font-bold text-neutral-800">{t('descriptionHeading')}</h2>
          <p className="text-[14px] leading-relaxed text-neutral-700">{description}</p>
        </section>
      )}

      {commonCauses.length > 0 && (
        <section className="mx-4 mt-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
          <h2 className="mb-2 text-[15px] font-bold text-neutral-800">{t('commonCausesHeading')}</h2>
          <ul className="space-y-2">
            {commonCauses.map((cause, i) => (
              <li key={i} className="flex items-start gap-2 text-[14px] leading-relaxed text-neutral-700">
                <span aria-hidden="true" className="mt-0.5 text-neutral-400">•</span>
                <span>{cause}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {whenToSeeDoctor.length > 0 && (
        <section className="mx-4 mt-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
          <h2 className="mb-2 text-[15px] font-bold text-neutral-800">
            {t('whenToSeeDoctorHeading')}
          </h2>
          <ul className="space-y-2">
            {whenToSeeDoctor.map((item, i) => (
              <li key={i} className="flex items-start gap-2 text-[14px] leading-relaxed text-neutral-700">
                <span aria-hidden="true" className="mt-0.5 text-life-600">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {specialties.length > 0 && (
        <section className="px-4 py-4">
          <h2 className="mb-3 text-[15px] font-bold text-neutral-800">{t('relatedSpecialtiesHeading')}</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {specialties.map((link) => {
              const name = localize(link.categories.name_translations);
              const count = doctorCounts.get(link.categories.id) ?? null;
              return (
                <Link
                  key={link.categories.id}
                  href={`/doctors?specialty=${link.categories.slug}`}
                  onClick={() =>
                    track('specialty_chip_click', symptom.id, { specialty: link.categories.slug })
                  }
                  className="flex min-h-11 flex-col justify-center rounded-xl border border-neutral-200 bg-white p-3.5 text-center shadow-card transition-colors active:bg-neutral-50"
                >
                  <span className="text-[14px] font-semibold text-neutral-900">{name}</span>
                  {count !== null && (
                    <span className="mt-0.5 text-[12px] text-neutral-500">
                      {t('doctorCountSuffix', { count })}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="px-4 py-2">
        <Link
          href={
            specialties.length > 0
              ? `/doctors?specialty=${specialties.map((s) => s.categories.slug).join(',')}`
              : '/doctors'
          }
          onClick={() => track('cta_click', symptom.id, { cta: 'find_related_doctors' })}
          className="flex h-12 items-center justify-center rounded-full bg-brand-600 text-[15px] font-semibold text-white shadow-brand"
        >
          {t('findRelatedDoctorsCta')}
        </Link>
      </div>

      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={title}
        subtitle="Vytanexa"
        url={pageUrl}
      />
    </div>
  );
}
