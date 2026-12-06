import { SectionHeader } from './SectionHeader';
import Link from 'next/link';
import Image from 'next/image';
import { MediaPlaceholder } from '@/components/shared/MediaPlaceholder';
import { createPublicClient } from '@/lib/supabase/public';
import { getLocalizedField } from '@/lib/i18n';
import { getT } from '@vytanexa/i18n/server';

/**
 * Trending Hospitals — VYTANEXA-BLUEPRINT.md § S04 SEC-08
 */
export async function TrendingHospitals() {
  const supabase = createPublicClient();
  const t = await getT('home.trendingHospitalsSection');
  const tCommon = await getT('common');
  const tHospital = await getT('hospital');
  const facilityLabels = tHospital.raw(
    'facility' as Parameters<typeof tHospital.raw>[0]
  ) as Record<string, string>;

  const { data: hospitals, error } = await supabase
    .from('hospitals')
    .select('id, slug, name_translations, cover_image_url, type, has_emergency_dept, facility_tags')
    .eq('verification_status', 'verified')
    .order('is_featured', { ascending: false })
    .order('is_trending', { ascending: false })
    .order('rating_avg', { ascending: false })
    .limit(8);

  if (error) {
    console.error('TrendingHospitals query failed:', error.message);
    return null;
  }

  if (!hospitals || hospitals.length === 0) {
    return null;
  }

  return (
    <section className="py-3">
      <SectionHeader title={t('heading')} href="/hospitals" seeAll={tCommon('seeAll')} />

      <div className="flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {hospitals.map((h) => {
          const name = getLocalizedField(h.name_translations);
          return (
            <Link
              key={h.id}
              href={`/hospitals/${h.slug}`}
              className="w-[200px] shrink-0 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-card"
            >
              <div className="relative h-[110px] w-full overflow-hidden bg-neutral-100">
                <MediaPlaceholder kind="hospital" />
                {h.cover_image_url && (
                  <Image
                    src={h.cover_image_url}
                    alt={name}
                    fill
                    sizes="200px"
                    className="object-cover"
                  />
                )}
              </div>
              <div className="p-3">
                <h3 className="line-clamp-2 text-[14px] font-semibold text-neutral-900">
                  {name}
                </h3>
                <span className="mt-1 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[11px] text-brand-600">
                  {tHospital.has(`type.${h.type}` as Parameters<typeof tHospital>[0])
                    ? tHospital(`type.${h.type}` as Parameters<typeof tHospital>[0])
                    : h.type}
                </span>
                {h.has_emergency_dept && (
                  <span className="ml-1 inline-block rounded-full bg-emergency-50 px-2 py-0.5 text-[10px] text-emergency-600">
                    🚨 {t('emergencyBadge')}
                  </span>
                )}
                {(h.facility_tags.includes('icu') || h.facility_tags.includes('ambulance')) && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {h.facility_tags.includes('icu') && (
                      <span className="inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] text-neutral-600">
                        {facilityLabels.icu}
                      </span>
                    )}
                    {h.facility_tags.includes('ambulance') && (
                      <span className="inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] text-neutral-600">
                        {facilityLabels.ambulance}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
