'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Siren, X, Ambulance, Building2, Droplet, Phone } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { NATIONAL_NUMBERS } from '@/components/emergency/NationalNumbersSection';
import { useT } from '@vytanexa/i18n/client';
import { useLocalizedField } from '@/lib/i18n-client';
import { useUiStore } from '@/stores/ui-store';
import type { Json } from '@vytanexa/database';

type SheetKind = 'ambulance' | 'hospital' | 'blood' | null;

/**
 * Emergency FAB — VYTANEXA-BLUEPRINT.md § S02 § 2.3 + § S12
 * Global, renders on every (main)-group page. Expands to 3 options,
 * each opening a condensed bottom sheet (fastest path to a phone
 * number, per S12's explicit design goal).
 *
 * National emergency numbers are hardcoded (never DB-dependent) per
 * S12's own instruction: "these render even with zero network
 * connectivity... this is the one page in the app that must work
 * offline." Since these are a bundled JS constant (NATIONAL_NUMBERS,
 * imported below) rather than fetched, they work regardless of
 * service-worker cache state. The `/emergency` route's own shell +
 * data now has a matching runtimeCaching rule in next.config.js (see
 * that file's own note) — was missing until this pass.
 */


/**
 * VYTANEXA-BLUEPRINT.md § S12 "Analytics": `emergency_call_click
 * {number_type}`. Added to match `EmergencyPageClient`'s identical
 * tracking — the FAB's tel: links are just as much an emergency call
 * as the full page's, so they should be counted the same way.
 */
function trackCall(numberType: string, label: string) {
  fetch('/api/analytics', {
    method: 'POST',
    body: JSON.stringify({
      event_type: 'emergency_call_click',
      metadata: { number_type: numberType, label, source: 'fab' },
    }),
  }).catch(() => {});
}

export function EmergencyFAB() {
  const localize = useLocalizedField();
  const t = useT('emergency');
  const tc = useT('common');
  const installRibbonActive = useUiStore((s) => s.installRibbonActive);
  const [expanded, setExpanded] = useState(false);
  const [activeSheet, setActiveSheet] = useState<SheetKind>(null);
  const [hospitals, setHospitals] = useState<
    { id: string; slug: string; name_translations: Json; phone: string }[]
  >([]);
  const [ambulances, setAmbulances] = useState<
    { id: string; name_translations: Json; phone: string }[]
  >([]);
  const [bloodBanks, setBloodBanks] = useState<
    { id: string; name_translations: Json; phone: string }[]
  >([]);
  const [loading, setLoading] = useState(false);
  // While reading (scrolling down) the FAB tucks to the screen edge so it never sits on top of
  // text, prices or buttons; scrolling up or tapping the visible edge brings it back.
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    if (installRibbonActive) setExpanded(false);
  }, [installRibbonActive]);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last + 8 && y > 120) setTucked(true);
      else if (y < last - 8 || y <= 120) setTucked(false);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [fetchFailed, setFetchFailed] = useState(false);

  const openSheet = async (kind: SheetKind) => {
    setExpanded(false);
    setActiveSheet(kind);
    setFetchFailed(false);
    if (kind === 'hospital' && hospitals.length === 0) {
      setLoading(true);
      const supabase = createClient();
      const { data, error } = await supabase
        .from('hospitals')
        .select('id, slug, name_translations, phone')
        .eq('verification_status', 'verified')
        .eq('has_emergency_dept', true)
        .limit(5);
      if (error) setFetchFailed(true);
      setHospitals(data ?? []);
      setLoading(false);
    }
    if (kind === 'ambulance' && ambulances.length === 0) {
      setLoading(true);
      const supabase = createClient();
      const { data, error } = await supabase
        .from('ambulance_services')
        .select('id, name_translations, phone')
        .eq('verification_status', 'verified')
        .eq('is_active', true)
        .limit(5);
      if (error) setFetchFailed(true);
      setAmbulances(data ?? []);
      setLoading(false);
    }
    // BLOOD-SERVICE-PLAN.md Phase C.6 — this sheet used to be a single
    // dead-end link with no direct number, unlike its 'hospital'
    // sibling above. Same pattern now: a few nearby blood banks with a
    // direct call button, "see all" link still there for the rest.
    if (kind === 'blood' && bloodBanks.length === 0) {
      setLoading(true);
      const supabase = createClient();
      const { data, error } = await supabase
        .from('hospitals')
        .select('id, name_translations, phone')
        .eq('verification_status', 'verified')
        .contains('facility_tags', ['blood_bank'])
        .limit(5);
      if (error) setFetchFailed(true);
      setBloodBanks(data ?? []);
      setLoading(false);
    }
  };

  return (
    <>
      {!installRibbonActive && (
        <>
          {expanded && (
            <div
              className="fixed inset-0 z-fab bg-neutral-900/20"
              onClick={() => setExpanded(false)}
              aria-hidden="true"
            />
          )}

          {/* BUGFIX (2026-09): right-4 anchored to the raw browser-window edge,
          so on desktop (after layout.tsx's centered 480px app-shell fix)
          the FAB floated in open space far right of the actual content
          column. This calc re-derives the same 16px inset from the app
          shell's right edge instead: on mobile 100vw ≤ 480px so it's
          identical to right-4 (16px); on desktop it sits 16px inside the
          visible column, matching BottomNav's bounded width. */}
      <div className="fixed bottom-[calc(theme(spacing.navbar)+16px+env(safe-area-inset-bottom))] right-[max(1rem,calc(50%-224px))] z-fab flex flex-col items-end gap-2">
        {expanded && (
          <>
            <FabOption
              icon={<Ambulance className="h-5 w-5" />}
              label={t('fab.ambulance')}
              onClick={() => openSheet('ambulance')}
            />
            <FabOption
              icon={<Droplet className="h-5 w-5" />}
              label={t('fab.bloodService')}
              onClick={() => openSheet('blood')}
            />
            <FabOption
              icon={<Building2 className="h-5 w-5" />}
              label={t('fab.nearbyHospital')}
              onClick={() => openSheet('hospital')}
            />
          </>
        )}

        <button
          onClick={() => {
            if (tucked && !expanded) { setTucked(false); return; }
            setExpanded((v) => !v);
          }}
          aria-label={t('fab.ariaLabel')}
          className={`flex h-14 w-14 items-center justify-center rounded-full bg-emergency-600 text-white shadow-xl transition-transform duration-200 active:scale-90 ${
            tucked && !expanded ? 'translate-x-10 opacity-90' : ''
          }`}
        >
          {expanded ? <X className="h-6 w-6" /> : <Siren className="h-6 w-6" />}
        </button>
          </div>
        </>
      )}

      <BottomSheet
        open={activeSheet === 'ambulance'}
        onClose={() => setActiveSheet(null)}
        title={t('fab.ambulance')}
      >
        {NATIONAL_NUMBERS.map((n) => (
          <a
            key={n.number}
            href={`tel:${n.number}`}
            onClick={() => trackCall('national', n.number)}
            className="mb-2 flex items-center justify-between rounded-lg bg-emergency-50 p-3"
          >
            <span className="text-[14px] font-semibold text-emergency-700">
              📞 {n.number} — {t(`nationalNumbers.${n.labelKey}` as Parameters<typeof t>[0])}
            </span>
            <Phone className="h-5 w-5 text-emergency-600" />
          </a>
        ))}
        {loading && <p className="py-3 text-center text-[13px] text-neutral-400">{tc('loading')}</p>}
        {fetchFailed && (
          <p className="py-3 text-center text-[13px] text-neutral-400">📡 {t('dataSections.needsInternet')}</p>
        )}
        {ambulances.map((a) => (
          <a
            key={a.id}
            href={`tel:${a.phone}`}
            onClick={() => trackCall('ambulance', a.id)}
            className="mb-2 flex items-center justify-between rounded-lg border border-neutral-100 p-3"
          >
            <span className="text-[14px] text-neutral-800">
              📞 {localize(a.name_translations)}
            </span>
            <Phone className="h-4 w-4 text-neutral-500" />
          </a>
        ))}
        <Link href="/emergency" className="block py-2 text-center text-[13px] text-brand-600">
          {t('seeAllNumbers')}
        </Link>
      </BottomSheet>

      <BottomSheet
        open={activeSheet === 'hospital'}
        onClose={() => setActiveSheet(null)}
        title={t('fab.nearbyHospital')}
      >
        {loading && <p className="py-3 text-center text-[13px] text-neutral-400">{tc('loading')}</p>}
        {!loading && fetchFailed && (
          <p className="py-3 text-center text-[13px] text-neutral-400">📡 {t('dataSections.needsInternet')}</p>
        )}
        {!loading && !fetchFailed && hospitals.length === 0 && (
          <p className="py-3 text-center text-[13px] text-neutral-400">
            {t('noEmergencyHospitalsYet')}
          </p>
        )}
        {hospitals.map((h) => (
          <div key={h.id} className="mb-2 flex items-center justify-between rounded-lg border border-neutral-100 p-3">
            <span className="text-[14px] text-neutral-800">
              {localize(h.name_translations)}
            </span>
            <a
              href={`tel:${h.phone}`}
              onClick={() => trackCall('local_hospital', h.id)}
              aria-label={t('callAriaLabel', { name: localize(h.name_translations) })}
            >
              <Phone className="h-4 w-4 text-emergency-600" />
            </a>
          </div>
        ))}
        <Link href="/emergency" className="block py-2 text-center text-[13px] text-brand-600">
          {t('seeAllServices')}
        </Link>
      </BottomSheet>

      <BottomSheet
        open={activeSheet === 'blood'}
        onClose={() => setActiveSheet(null)}
        title={t('fab.bloodService')}
      >
        {loading && <p className="py-3 text-center text-[13px] text-neutral-400">{tc('loading')}</p>}
        {!loading && fetchFailed && (
          <p className="py-3 text-center text-[13px] text-neutral-400">📡 {t('dataSections.needsInternet')}</p>
        )}
        {!loading && !fetchFailed && bloodBanks.length === 0 && (
          <p className="py-3 text-center text-[13px] text-neutral-400">
            {t('noBloodBanksYet')}
          </p>
        )}
        {bloodBanks.map((b) => (
          <div key={b.id} className="mb-2 flex items-center justify-between rounded-lg border border-neutral-100 p-3">
            <span className="text-[14px] text-neutral-800">
              🩸 {localize(b.name_translations)}
            </span>
            <a
              href={`tel:${b.phone}`}
              onClick={() => trackCall('blood_bank', b.id)}
              aria-label={t('callAriaLabel', { name: localize(b.name_translations) })}
            >
              <Phone className="h-4 w-4 text-emergency-600" />
            </a>
          </div>
        ))}
        <Link href="/health/blood-services" className="block py-2 text-center text-[13px] text-brand-600">
          {t('seeBloodBankList')}
        </Link>
      </BottomSheet>
    </>
  );
}

function FabOption({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 rounded-full bg-white py-2 pl-3 pr-4 shadow-md animate-slide-up"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emergency-50 text-emergency-600">
        {icon}
      </span>
      <span className="text-[13px] font-medium text-neutral-800">{label}</span>
    </button>
  );
}
