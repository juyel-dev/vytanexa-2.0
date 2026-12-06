'use client';

import { Phone } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';

/**
 * National Emergency Numbers — VYTANEXA-BLUEPRINT.md § S12 "National
 * Numbers (Hardcoded, Not DB-Dependent)": "These render even with zero
 * network connectivity ... this is the one page in the app that must
 * work offline."
 *
 * Deliberately its own lightweight component (no Supabase client, no
 * Zustand store — just `fetch()` for analytics, same fire-and-forget
 * pattern as everywhere else) so this section never depends on the
 * heavier `EmergencyDataSections` bundle. See `emergency/page.tsx`
 * for why that split matters for bundle size, not just semantics.
 *
 * `labelKey` (not a hardcoded label) so both this component and
 * `EmergencyFAB.tsx` (which also renders this list) can resolve the
 * display label through `emergency.nationalNumbers.*` in the caller's
 * own locale.
 */
export const NATIONAL_NUMBERS = [
  { labelKey: 'ambulance', number: '102', type: 'ambulance' },
  { labelKey: 'emergencyAlt', number: '108', type: 'emergency_alt' },
  { labelKey: 'police', number: '100', type: 'police' },
  { labelKey: 'fire', number: '101', type: 'fire' },
  { labelKey: 'womenHelpline', number: '1091', type: 'women_helpline' },
  { labelKey: 'childHelpline', number: '1098', type: 'child_helpline' },
  { labelKey: 'mentalHealth', number: '14416', type: 'mental_health' },
  { labelKey: 'cyberCrime', number: '1930', type: 'cyber_crime' },
] as const;

function trackNational(n: (typeof NATIONAL_NUMBERS)[number]) {
  fetch('/api/analytics', {
    method: 'POST',
    body: JSON.stringify({
      event_type: 'emergency_call_click',
      metadata: { number_type: 'national', label: `${n.number}_${n.type}` },
    }),
  }).catch(() => {});
}

export function NationalNumbersSection() {
  const t = useT('emergency');
  const label = (n: (typeof NATIONAL_NUMBERS)[number]) => t(`nationalNumbers.${n.labelKey}` as Parameters<typeof t>[0]);
  const [primary, secondary] = [NATIONAL_NUMBERS.slice(0, 2), NATIONAL_NUMBERS.slice(2)];
  return (
    <section className="bg-emergency-50 px-4 pb-4 pt-4">
      <h2 className="mb-3 text-[15px] font-bold text-emergency-700">{t('nationalNumbers.heading')}</h2>
      {/* The two life-threatening numbers are the biggest targets on the page. */}
      <div className="grid grid-cols-2 gap-2">
        {primary.map((n) => (
          <a
            key={n.number}
            href={`tel:${n.number}`}
            onClick={() => trackNational(n)}
            aria-label={`${n.number} ${label(n)}`}
            className="flex min-h-[88px] flex-col items-center justify-center gap-0.5 rounded-xl bg-emergency-600 px-2 py-3 text-white shadow-card active:bg-emergency-700"
          >
            <span className="flex items-center gap-2 text-[28px] font-extrabold leading-none"><Phone className="h-6 w-6" aria-hidden />{n.number}</span>
            <span className="text-[13px] font-medium text-white/90">{label(n)}</span>
          </a>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {secondary.map((n) => (
          <a
            key={n.number}
            href={`tel:${n.number}`}
            onClick={() => trackNational(n)}
            aria-label={`${n.number} ${label(n)}`}
            className="flex min-h-[56px] items-center gap-3 rounded-xl bg-white px-3 py-2 shadow-card active:bg-neutral-50"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emergency-50 text-emergency-600"><Phone className="h-4 w-4" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-[16px] font-bold leading-tight text-neutral-900">{n.number}</span>
              <span className="block truncate text-[12px] text-neutral-600">{label(n)}</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
