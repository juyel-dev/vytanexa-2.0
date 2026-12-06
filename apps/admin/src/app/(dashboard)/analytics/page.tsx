import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { AnalyticsDashboard } from '@/components/analytics/AnalyticsDashboard';
import { requireReadCount, requireReadData } from '@/lib/admin-read';
import { fillDaily, parseAnalyticsSummary } from '@/lib/analytics-summary';

export const dynamic = 'force-dynamic';

type SP = { range?: string };

/** id -> display name (bn, then en, then slug) for the few ranked rows. */
async function nameMap(supabase: ReturnType<typeof createServiceRoleClient>, table: 'doctors' | 'locations', ids: string[]) {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const res = await supabase.from(table).select('id, name_translations, slug').in('id', ids);
  const rows = requireReadData(res.data, res.error) as unknown as { id: string; name_translations: { bn?: string; en?: string } | null; slug: string }[];
  for (const r of rows) names.set(r.id, r.name_translations?.bn || r.name_translations?.en || r.slug);
  return names;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: SP }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();
  const range = searchParams.range === '7d' ? '7d' : searchParams.range === '90d' ? '90d' : '30d';
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const sincePrev = new Date(Date.now() - days * 2 * 24 * 60 * 60 * 1000).toISOString();

  // cards: counts for current range and previous range for % delta
  const cardRes = await Promise.all([
    supabase.from('analytics_events').select('id', { count: 'exact', head: true }).in('event_type', ['doctor_view', 'hospital_view', 'article_view', 'page_view', 'search']).gte('created_at', since),
    supabase.from('analytics_events').select('id', { count: 'exact', head: true }).in('event_type', ['doctor_view', 'hospital_view', 'article_view', 'page_view', 'search']).gte('created_at', sincePrev).lt('created_at', since),
    supabase.from('analytics_events').select('id', { count: 'exact', head: true }).eq('event_type', 'call_click').gte('created_at', since),
    supabase.from('analytics_events').select('id', { count: 'exact', head: true }).eq('event_type', 'whatsapp_click').gte('created_at', since),
    supabase.from('leads').select('id', { count: 'exact', head: true }).gte('created_at', since),
  ]);
  const [pageViews, pageViewsPrev, callClicks, waClicks, newLeads] = cardRes.map((r) => requireReadCount(r.count, r.error));

  // Daily traffic and the top lists are grouped inside the database over the WHOLE window
  // (#144), never from a capped row sample, so rankings and CSV exports stay exact.
  const summaryRes = await supabase.rpc('admin_analytics_summary' as never, { p_since: since, p_top: 5 } as never);
  const summary = parseAnalyticsSummary(requireReadData(summaryRes.data as unknown, summaryRes.error));
  const daily = fillDaily(summary.daily, days);

  const topDocIds = summary.top_doctors.map((d) => d.id);
  const docNames = await nameMap(supabase, 'doctors', topDocIds);
  const topDoctors = summary.top_doctors.map((d) => ({ id: d.id, name: docNames.get(d.id) ?? d.id.slice(0, 8), views: d.count }));

  const topSearches = summary.top_searches.map((s) => ({ query: s.query, count: s.count }));

  const locNames = await nameMap(supabase, 'locations', summary.top_locations.map((l) => l.id));
  const topLocations = summary.top_locations.map((l) => ({ id: l.id, name: locNames.get(l.id) ?? l.id.slice(0, 8), count: l.count }));

  const pct = (cur: number | null, prev: number | null) => {
    if (prev == null || prev === 0) return cur && cur > 0 ? 100 : 0;
    if (cur == null) return 0;
    return Math.round(((cur - prev) / prev) * 100);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">অ্যানালিটিক্স</h1>
        <p className="mt-1 text-admin-body text-neutral-500">analytics_events থেকে রিড-ওনলি রিপোর্ট — কোনো write নেই।</p>
      </div>
      <AnalyticsDashboard
        range={range}
        cards={{
          pageViews: pageViews ?? 0,
          pageViewsDelta: pct(pageViews ?? 0, pageViewsPrev ?? 0),
          callClicks: callClicks ?? 0,
          waClicks: waClicks ?? 0,
          newLeads: newLeads ?? 0,
        }}
        daily={daily}
        topDoctors={topDoctors}
        topSearches={topSearches}
        topLocations={topLocations}
      />
    </div>
  );
}
