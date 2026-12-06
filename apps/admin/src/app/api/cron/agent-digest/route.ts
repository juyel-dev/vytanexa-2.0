import 'server-only';
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { purgeOAuth } from '@/lib/oauth-store-supabase';
import { findAnomalies, sendAnomalyAlert, sendWeeklyReport } from '@/lib/agent-digest';

export const dynamic = 'force-dynamic';

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * GET /api/cron/agent-digest — called daily by Vercel Cron (sends
 * `Authorization: Bearer $CRON_SECRET`). Always checks for anomalies and
 * alerts only if there are any; on Mondays (UTC) it also sends the weekly
 * report. `?force=weekly` sends the report now (still needs the secret).
 * Refuses to run at all when CRON_SECRET is not configured.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: 'cron_not_configured' }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const anomalies = await findAnomalies(db);
  const alerted = await sendAnomalyAlert(anomalies);

  const force = new URL(request.url).searchParams.get('force') === 'weekly';
  const weekly = force || new Date().getUTCDay() === 1 ? await sendWeeklyReport(db) : false;

  const purged = await purgeOAuth(db).catch(() => null); // housekeeping must never fail the digest

  return NextResponse.json({ ok: true, anomalies: anomalies.map((a) => a.code), alerted, weekly, purged });
}
