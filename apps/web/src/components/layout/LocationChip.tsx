'use client';

import { useState } from 'react';
import { MapPin, ChevronDown } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useT } from '@vytanexa/i18n/client';
import { useLocationNames } from '@/lib/use-location-names';
import { BottomSheet } from '@/components/ui/BottomSheet';

// Same code-splitting rationale as EmergencyFAB (see (main)/layout.tsx)
// -- the picker's Supabase browser-client queries only matter once the
// user actually taps the chip, so they shouldn't weigh down first load.
const LocationPickerSheet = dynamic(
  () => import('./LocationPickerSheet').then((m) => m.LocationPickerSheet),
  { ssr: false }
);

/**
 * Location Chip — VYTANEXA-BLUEPRINT.md § S02 § 2.4 + § S04 (below top
 * bar on Home/List/Search pages). Reads the shared Zustand location
 * store (persisted client-side) so every page that renders this chip
 * stays in sync automatically once the user picks a location once.
 */
export function LocationChip({ tone = 'light' }: { tone?: 'light' | 'onDark' | 'bar' }) {
  const [open, setOpen] = useState(false);
  const { districtName, stateName, subDistrictName } = useLocationNames();
  const t = useT('location');

  const label = tone === 'bar'
    ? districtName || t('chipPlaceholder')
    : stateName
    ? subDistrictName
      ? `${stateName} · ${districtName} · ${subDistrictName}`
      : `${stateName} · ${districtName}`
    : t('chipPlaceholder');

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`flex min-h-11 max-w-full items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 ${
          tone === 'bar'
            ? `min-w-0 focus-visible:ring-brand-600 ${stateName ? 'border border-brand-600/25 bg-brand-50 text-brand-700' : 'bg-brand-600 text-white hover:bg-brand-700'}`
            : tone === 'onDark'
            ? `text-white focus-visible:ring-white ${stateName ? 'bg-white/15 hover:bg-white/20' : 'border border-white/70 hover:bg-white/10'}`
            : `mx-4 my-2 focus-visible:ring-brand-600 ${stateName ? 'bg-neutral-100 text-neutral-700' : 'border border-brand-600/40 text-brand-600'}`
        }`}
      >
        <MapPin className="h-3.5 w-3.5" />
        <span className="truncate">{label}</span>
        <ChevronDown className="h-3 w-3 shrink-0" />
      </button>

      {/* Modal (portaled) so it never gets squeezed into the narrow top bar. */}
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('sheetTitle')}>
        {open && <LocationPickerSheet open={open} onClose={() => setOpen(false)} bare />}
      </BottomSheet>
    </>
  );
}
