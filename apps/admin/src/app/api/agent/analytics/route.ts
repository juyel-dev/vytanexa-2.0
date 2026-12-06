import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAgent } from '@/lib/agent-auth';
import { fillDaily, parseAnalyticsSummary } from '@/lib/analytics-summary';

const querySchema = z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d), '7, 30 or 90').default(30) });

type Named = { id: string; name_translations: { en?: string; bn?: string } | null };
const nameOf = (r: Named | undefined) => r?.name_translations?.en || r?.name_translations?.bn || null;

/**
 * GET /api/agent/analytics?days=7|30|90 — aggregate traffic only: events per UTC day, top doctors and
 * top locations (public names). Search text is deliberately NOT returned: people type names and phone
 * numbers into search boxes. Scope: read.
 */
export async function GET(request: Request) {
  const auth = await requireAgent(request, 'read');
  if ('error' in auth) return auth.error;
  const { db } = auth.agent;

  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: 'invalid_query', allowed_days: [7, 30, 90] }, { status: 400 });
  const days = parsed.data.days;

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db.rpc('admin_analytics_summary' as never, { p_since: since, p_top: 10 } as never);
  if (error) return NextResponse.json({ error: 'query_failed' }, { status: 500 });

  let summary;
  try {
    summary = parseAnalyticsSummary(data);
  } catch {
    return NextResponse.json({ error: 'query_failed' }, { status: 500 });
  }

  const [doctors, locations] = await Promise.all([
    summary.top_doctors.length
      ? db.from('doctors').select('id, name_translations').in('id', summary.top_doctors.map((d) => d.id))
      : Promise.resolve({ data: [] as Named[] }),
    summary.top_locations.length
      ? db.from('locations').select('id, name_translations').in('id', summary.top_locations.map((l) => l.id))
      : Promise.resolve({ data: [] as Named[] }),
  ]);
  const doctorById = new Map(((doctors.data ?? []) as Named[]).map((r) => [r.id, r]));
  const locationById = new Map(((locations.data ?? []) as Named[]).map((r) => [r.id, r]));

  const daily = fillDaily(summary.daily, days);
  return NextResponse.json({
    days,
    since,
    total_events: daily.reduce((sum, d) => sum + d.count, 0),
    daily,
    top_doctors: summary.top_doctors.map((d) => ({ id: d.id, name: nameOf(doctorById.get(d.id)), views: d.count })),
    top_locations: summary.top_locations.map((l) => ({ id: l.id, name: nameOf(locationById.get(l.id)), events: l.count })),
  });
}
