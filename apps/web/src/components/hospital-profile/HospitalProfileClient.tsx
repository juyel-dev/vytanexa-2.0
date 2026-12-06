'use client';

import { useEffect, useState } from 'react';
import { ProfileTopBar } from '@/components/layout/ProfileTopBar';
import { Phone, Navigation, Star } from 'lucide-react';
import { useLocalizedField } from '@/lib/i18n-client';
import { useT } from '@vytanexa/i18n/client';
import type { HospitalDetail } from '@/lib/queries/hospital-detail';
import type { MatchedService } from './ServicesTab';
import type { BloodStockRow } from '@/lib/queries/blood-services';
import { GalleryCarousel } from './GalleryCarousel';
import { InfoTab } from './InfoTab';
import { DoctorsTab } from './DoctorsTab';
import { ServicesTab } from './ServicesTab';
import { ReviewsTab, type Review } from '@/components/shared/ReviewsTab';
import { ShareSheet } from '@/components/shared/ShareSheet';
import { MoreOptionsSheet } from '@/components/shared/MoreOptionsSheet';
import { DataReportSheet } from '@/components/shared/DataReportSheet';

/**
 * Hospital Profile — VYTANEXA-BLUEPRINT.md § S08 "Hospital Detail
 * Page". Structure per spec: "Transparent→solid topbar → Image
 * gallery → Hero info block → Sticky tab bar → Sticky bottom bar
 * (call + directions)." Client-side tab switching, same as S07 (not a
 * route change).
 */
type TabKey = 'info' | 'doctors' | 'services' | 'reviews';

export function HospitalProfileClient({
  hospital,
  reviews,
  matchedServices,
  unmatchedServiceKeys,
  bloodStock,
  pageUrl,
}: {
  hospital: HospitalDetail;
  reviews: Review[];
  matchedServices: MatchedService[];
  unmatchedServiceKeys: string[];
  bloodStock: BloodStockRow[];
  pageUrl: string;
}) {
  const localize = useLocalizedField();
  const t = useT('hospital');
  const TYPE_LABELS: Record<string, string> = {
    hospital: t('typeFull.hospital'),
    clinic: t('typeFull.clinic'),
    diagnostic: t('typeFull.diagnostic'),
    nursing_home: t('typeFull.nursing_home'),
  };
  const TABS: [TabKey, string][] = [
    ['info', t('tabs.info')],
    ['doctors', t('tabs.doctors')],
    ['services', t('tabs.services')],
    ['reviews', t('tabs.reviews')],
  ];
  const [activeTab, setActiveTab] = useState<TabKey>('info');

  // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per hospital page view, not on every render
  useEffect(() => {
    fetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({ event_type: 'hospital_view', entity_type: 'hospital', entity_id: hospital.id }),
    }).catch(() => {});
  }, [hospital.id]);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const name = localize(hospital.name_translations);
  const doctorCount = hospital.doctor_hospital_links.filter((l) => l.doctors !== null).length;
  const callNumber = hospital.has_emergency_dept
    ? (hospital.whatsapp_number ?? hospital.phone)
    : hospital.phone;
  const directionsHref = hospital.map_link
    ? hospital.map_link
    : hospital.latitude && hospital.longitude
      ? `https://www.google.com/maps/search/?api=1&query=${hospital.latitude},${hospital.longitude}`
      : hospital.address_line
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hospital.address_line)}`
        : null;

  return (
    <div className="pb-24">
      <ProfileTopBar
        backHref="/hospitals"
        title={name}
        onShare={() => setShareOpen(true)}
        onMore={() => setMoreOpen(true)}
      />

      {/* Image gallery */}
      <div className="-mt-topbar">
        <GalleryCarousel
          images={hospital.gallery_images.length > 0 ? hospital.gallery_images : hospital.cover_image_url ? [hospital.cover_image_url] : []}
          alt={name}
        />
      </div>

      {/* Hero info block */}
      <div className="px-4 py-4">
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-[20px] font-bold text-neutral-900">{name}</h1>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {hospital.verification_status === 'verified' && (
              <span className="rounded-full bg-life-50 px-2 py-0.5 text-[11px] font-semibold text-life-700">
                {t('verifiedBadge')}
              </span>
            )}
            {hospital.has_emergency_dept && (
              <span className="rounded-full bg-emergency-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                {t('emergencyBadgeShort')}
              </span>
            )}
          </div>
        </div>

        <p className="mt-1 text-[14px] text-neutral-600">
          🏥 {TYPE_LABELS[hospital.type] ?? hospital.type}
        </p>

        {hospital.rating_count > 0 && (
          <button
            onClick={() => setActiveTab('reviews')}
            className="mt-1.5 flex items-center gap-1"
          >
            <Star className="h-4 w-4 fill-accent-500 text-accent-500" />
            <span className="text-[14px] font-bold text-neutral-900">{hospital.rating_avg}</span>
            <span className="text-[13px] text-neutral-500">{t('reviewCountLabel', { count: hospital.rating_count })}</span>
          </button>
        )}

        <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-neutral-600">
          📍 {hospital.address_line}
        </p>

        {hospital.has_emergency_dept && (
          <div className="mt-3 rounded-md bg-emergency-50 px-3 py-2.5">
            <p className="text-[12px] font-semibold text-emergency-700">{t('emergency247Label')}</p>
            <a href={`tel:${callNumber}`} className="text-[14px] font-bold text-emergency-700">
              📞 {callNumber}
            </a>
          </div>
        )}
      </div>

      {/* Sticky tab bar */}
      <div className="sticky top-topbar z-sticky flex border-b border-neutral-200 bg-white">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex-1 border-b-2 py-3 text-[14px] font-semibold ${
              activeTab === key
                ? 'border-brand-600 text-neutral-900'
                : 'border-transparent text-neutral-500'
            }`}
          >
            {label}
            {key === 'doctors' && doctorCount > 0 && ` (${doctorCount})`}
            {key === 'reviews' && hospital.rating_count > 0 && ` (${hospital.rating_count})`}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'info' && <InfoTab hospital={hospital} />}
      {activeTab === 'doctors' && <DoctorsTab links={hospital.doctor_hospital_links} />}
      {activeTab === 'services' && (
        <ServicesTab
          matched={matchedServices}
          unmatchedKeys={unmatchedServiceKeys}
          bloodStock={bloodStock}
        />
      )}
      {activeTab === 'reviews' && (
        <ReviewsTab
          entityType="hospital"
          entityId={hospital.id}
          entityName={name}
          reviews={reviews}
          ratingAvg={hospital.rating_avg}
          ratingCount={hospital.rating_count}
        />
      )}

      {/* Sticky bottom bar — call + directions, no fee display
          (S08: "hospitals don't have single appointment fee like
          doctors") */}
      <div data-install-bottom-surface className="fixed bottom-0 left-1/2 z-navbar grid h-[72px] w-full max-w-[480px] -translate-x-1/2 grid-cols-2 gap-2 border-t border-neutral-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
        <a
          href={`tel:${callNumber}`}
          onMouseDown={() =>
            fetch('/api/analytics', {
              method: 'POST',
              body: JSON.stringify({
                event_type: 'call_click',
                entity_type: 'hospital',
                entity_id: hospital.id,
              }),
              keepalive: true,
            }).catch(() => {})
          }
          className="flex items-center justify-center gap-2 rounded-md bg-brand-600 text-[15px] font-semibold text-white"
        >
          <Phone className="h-4 w-4" /> {t('callCta')}
        </a>
        {directionsHref ? (
          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-md border border-neutral-200 text-[15px] font-semibold text-neutral-700"
          >
            <Navigation className="h-4 w-4" /> {t('directionsCta')}
          </a>
        ) : (
          <span className="flex items-center justify-center gap-2 rounded-md border border-neutral-100 text-[15px] font-semibold text-neutral-300">
            <Navigation className="h-4 w-4" /> {t('directionsCta')}
          </span>
        )}
      </div>

      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={name}
        subtitle={TYPE_LABELS[hospital.type] ?? hospital.type}
        url={pageUrl}
        entityType="hospital"
        entityId={hospital.id}
      />
      <MoreOptionsSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        onReportClick={() => setReportOpen(true)}
      />
      <DataReportSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        entityType="hospital"
        entityId={hospital.id}
      />
    </div>
  );
}
