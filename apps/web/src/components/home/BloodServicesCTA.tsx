import Link from 'next/link';
import { Droplet } from 'lucide-react';
import { getT } from '@vytanexa/i18n/server';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

/**
 * Blood Services CTA — VYTANEXA-BLUEPRINT.md § S04 SEC-12
 * Static banner, no query needed — always visible per spec (admin
 * toggle for this section lives in homepage_settings, not a data
 * dependency of the component itself).
 */
export async function BloodServicesCTA() {
  const t = await getT('home.bloodCta');
  return (
    <section className="mx-4 my-4 rounded-2xl border border-emergency-100 bg-emergency-50 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emergency-600 text-white">
          <Droplet className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h2 className="font-bengali-display text-[18px] font-bold leading-tight tracking-tight text-neutral-900">{t('heading')}</h2>
          <p className="mt-0.5 text-[13px] text-neutral-600">{t('subtitle')}</p>
        </div>
      </div>

      {/* Each group opens blood services pre-filtered to that group. */}
      <div className="my-4 grid grid-cols-4 gap-2">
        {BLOOD_GROUPS.map((g) => (
          <Link
            key={g}
            href={`/health/blood-services?group=${encodeURIComponent(g)}`}
            className="flex h-10 items-center justify-center rounded-lg border border-emergency-100 bg-white text-[14px] font-bold text-emergency-600 transition-colors hover:bg-emergency-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emergency-600"
          >
            {g}
          </Link>
        ))}
      </div>

      <Link
        href="/health/blood-services"
        className="flex h-12 items-center justify-center rounded-lg bg-emergency-600 text-[15px] font-semibold text-white transition-colors hover:bg-emergency-600/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emergency-600 focus-visible:ring-offset-2"
      >
        {t('cta')}
      </Link>
    </section>
  );
}
