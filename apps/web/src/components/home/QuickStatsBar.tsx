import { createPublicClient } from '@/lib/supabase/public';
import { getT } from '@vytanexa/i18n/server';

/**
 * Quick Stats Bar — VYTANEXA-BLUEPRINT.md § S04 SEC-03
 * Live counts from the real Supabase project. Uses `head: true` count
 * queries (no row data fetched, just the count — cheap even as the
 * tables grow to thousands of rows).
 *
 * Client-side count-up animation (S04 spec: 0 → actual over 1200ms on
 * viewport entry) is deferred to a later pass — this Server Component
 * renders the final numbers directly, which is correct and complete on
 * its own; the animation is a progressive enhancement, not a
 * correctness requirement.
 */
export async function QuickStatsBar() {
  const supabase = createPublicClient();
  const t = await getT('home.quickStats');
  const tNav = await getT('nav');

  const [{ count: doctorCount }, { count: hospitalCount }, { count: districtCount }] =
    await Promise.all([
      supabase
        .from('doctors')
        .select('*', { count: 'exact', head: true })
        .eq('verification_status', 'verified'),
      supabase
        .from('hospitals')
        .select('*', { count: 'exact', head: true })
        .eq('verification_status', 'verified'),
      supabase
        .from('locations')
        .select('*', { count: 'exact', head: true })
        .eq('type', 'district')
        .eq('is_active', true),
    ]);

  const stats = [
    { label: tNav('doctors'), value: doctorCount ?? 0 },
    { label: tNav('hospitals'), value: hospitalCount ?? 0 },
    { label: t('districts'), value: districtCount ?? 0 },
  ];

  // All-zero is a legitimate early-launch state: still rendered, so the live counts are visibly wired up.
  return (
    <section className="px-4 pt-3" aria-label={t('districts')}>
      <dl className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[12px] text-neutral-500">
        {stats.map(({ label, value }, i) => (
          <div key={label} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="text-neutral-300">·</span>}
            <dd className="font-bold tabular-nums text-brand-700">{value}+</dd>
            <dt>{label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
