'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Phone, Ambulance, Droplet, Building2 } from 'lucide-react';
import { useLocationStore } from '@/stores/location-store';
import { LocationChip } from '@/components/layout/LocationChip';
import { useLocalizedField } from '@/lib/i18n-client';
import { useT } from '@vytanexa/i18n/client';
import type { Json } from '@vytanexa/database';
import { useLocationNames } from '@/lib/use-location-names';

type EmergencyHospital = {
  id: string;
  slug: string;
  name_translations: Json;
  phone: string;
  address_line: string;
};
type AmbulanceProvider = { id: string; name_translations: Json; phone: string };
type BloodBankRow = {
  id: string;
  name_translations: Json;
  phone: string;
};

function trackCall(numberType: string, label: string) {
  fetch('/api/analytics', {
    method: 'POST',
    body: JSON.stringify({
      event_type: 'emergency_call_click',
      metadata: { number_type: numberType, label },
    }),
  }).catch(() => {
    // fire-and-forget, matches HeroBannerSliderClient's ad_click pattern
  });
}

/**
 * Emergency Data Sections — VYTANEXA-BLUEPRINT.md § S12: Location Chip
 * + the hospital/blood-bank/ambulance sections, everything on the page
 * that genuinely needs a network round-trip. Deliberately split out
 * from `NationalNumbersSection` (hardcoded, no fetch at all).
 *
 * Fetches via `/api/emergency-data` (a Route Handler) rather than the
 * browser Supabase client directly — see that route's own comment for
 * why: this component tried `createClient()` from `lib/supabase/
 * client.ts` first (matching `EmergencyFAB`'s existing pattern) and it
 * pushed the page to 171KB First Load JS, over S22's 150KB budget, in
 * a way `next/dynamic({ssr:false})` didn't resolve. Every other list
 * page in this app (hospitals, doctors, lab-tests, blood-services)
 * already fetches server-side or via a Route Handler for exactly this
 * reason — this just brings S12 in line with that established pattern.
 *
 * District filtering: when a district is selected via the Location
 * Chip, the hospital/ambulance queries scope to it (`location_id`
 * equality on the server) — exact real filtering, not just a sort
 * tiebreaker. Blood banks stay nationwide (S11's `getBloodBanks`
 * doesn't take a district param yet). With no district selected,
 * everything shows nationally.
 *
 * This page is the first to actually wire up `useLocationStore` for
 * real filtering. S08/S10/S11 deferred location filtering with a note
 * that no selector existed anywhere in the app yet — that note was
 * incorrect (the Location Chip + store already existed from earlier
 * foundational work); flagged in TODO.md as worth revisiting for
 * those pages too.
 */
function CallRow({ title, sub, href, phone, onCall }: { title: string; sub?: string; href?: string; phone: string; onCall: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-card">
      <div className="min-w-0 flex-1">
        {href ? (
          <Link href={href} className="block truncate text-[15px] font-semibold text-neutral-900">{title}</Link>
        ) : (
          <span className="block truncate text-[15px] font-semibold text-neutral-900">{title}</span>
        )}
        {sub && <p className="truncate text-[13px] text-neutral-500">{sub}</p>}
        <p className="text-[13px] text-neutral-500">{phone}</p>
      </div>
      <a
        href={`tel:${phone}`}
        onClick={onCall}
        aria-label={`${title} ${phone}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emergency-600 text-white active:bg-emergency-700"
      >
        <Phone className="h-5 w-5" aria-hidden />
      </a>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden className="space-y-2">
      {[0, 1].map((i) => <div key={i} className="h-[76px] animate-pulse rounded-xl bg-neutral-100" />)}
    </div>
  );
}

export function EmergencyDataSections() {
  const { districtId } = useLocationStore();
  const { districtName } = useLocationNames();
  const localize = useLocalizedField();
  const t = useT('emergency');
    const [hospitals, setHospitals] = useState<EmergencyHospital[]>([]);
  const [bloodBanks, setBloodBanks] = useState<BloodBankRow[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchFailed, setFetchFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFetchFailed(false);

    const params = districtId ? `?district=${districtId}` : '';
    fetch(`/api/emergency-data${params}`)
      .then((res) => {
        if (!res.ok) throw new Error(`emergency-data ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        setHospitals(json.hospitals ?? []);
        setAmbulances(json.ambulances ?? []);
        setBloodBanks(json.bloodBanks ?? []);
        setLoading(false);
      })
      .catch(() => {
        // S12: "graceful 'ইন্টারনেট সংযোগ দরকার' note only on the
        // sections that need fresh data" — a failed fetch (offline,
        // no cached response yet) must not render identically to
        // "genuinely zero hospitals/ambulances here," which would
        // wrongly tell a panicking offline user no help exists.
        if (!cancelled) {
          setLoading(false);
          setFetchFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [districtId]);

  return (
    <>
      <div className="border-b border-neutral-100">
        <LocationChip />
      </div>

      <section className="px-4 py-4">
        <h2 className="mb-3 flex items-center gap-1.5 text-[15px] font-bold text-neutral-800">
          <Building2 className="h-4 w-4" /> {t('dataSections.hospitalsHeading')}
        </h2>
        {loading ? (
          <ListSkeleton />
        ) : fetchFailed ? (
          <p className="text-[13px] text-neutral-400">📡 {t('dataSections.needsInternet')}</p>
        ) : hospitals.length === 0 ? (
          <p className="text-[13px] text-neutral-400">
            {districtName
              ? t('dataSections.noHospitalsYetInDistrict', { district: districtName })
              : t('noEmergencyHospitalsYet')}
          </p>
        ) : (
          hospitals.map((h) => (
            <CallRow key={h.id} title={localize(h.name_translations)} sub={h.address_line} href={`/hospitals/${h.slug}`} phone={h.phone} onCall={() => trackCall('local_hospital', h.id)} />
          ))
        )}
      </section>

      <section className="border-t border-neutral-100 px-4 py-4">
        <h2 className="mb-3 flex items-center gap-1.5 text-[15px] font-bold text-neutral-800">
          <Droplet className="h-4 w-4" /> {t('dataSections.bloodBanksHeading')}
        </h2>
        {loading ? (
          <ListSkeleton />
        ) : fetchFailed ? (
          <p className="text-[13px] text-neutral-400">📡 {t('dataSections.needsInternet')}</p>
        ) : bloodBanks.length === 0 ? (
          <p className="text-[13px] text-neutral-400">{t('noBloodBanksYet')}</p>
        ) : (
          bloodBanks.slice(0, 3).map((b) => (
            <CallRow key={b.id} title={localize(b.name_translations)} phone={b.phone} onCall={() => trackCall('blood_bank', b.id)} />
          ))
        )}
        <Link
          href="/health/blood-services"
          className="mt-1 flex min-h-[44px] items-center justify-center text-[14px] font-semibold text-brand-600"
        >
          {t('dataSections.seeAllBloodServices')}
        </Link>
      </section>

      <section className="border-t border-neutral-100 px-4 py-4">
        <h2 className="mb-3 flex items-center gap-1.5 text-[15px] font-bold text-neutral-800">
          <Ambulance className="h-4 w-4" /> {t('dataSections.ambulanceHeading')}
        </h2>
        {loading ? (
          <ListSkeleton />
        ) : fetchFailed ? (
          <p className="text-[13px] text-neutral-400">📡 {t('dataSections.needsInternet')}</p>
        ) : ambulances.length === 0 ? (
          <p className="text-[13px] text-neutral-400">
            {districtName
              ? t('dataSections.noAmbulanceYetInDistrict', { district: districtName })
              : t('dataSections.noAmbulanceYet')}
          </p>
        ) : (
          ambulances.map((a) => (
            <CallRow key={a.id} title={localize(a.name_translations)} phone={a.phone} onCall={() => trackCall('ambulance', a.id)} />
          ))
        )}
      </section>
    </>
  );
}
