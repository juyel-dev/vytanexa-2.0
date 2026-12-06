import 'server-only';
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { dispatchDueNotifications } from '@/lib/notification-dispatch';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(request.headers.get('authorization') ?? '');
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * GET /api/cron/dispatch-notifications — pushes scheduled announcements that are due.
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; any external scheduler can call it the
 * same way for a finer cadence. Safe to call often: each notification is pushed at most once.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: 'cron_not_configured' }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const supabase = createServiceRoleClient();
    const summary = await dispatchDueNotifications(supabase);
    // Housekeeping: devices unused for 180 days and delivery records older than 60 days.
    const [subs, deliveries] = await Promise.all([
      supabase.rpc('prune_push_subscriptions'),
      supabase.rpc('prune_push_deliveries'),
    ]);
    return NextResponse.json({
      ...summary,
      pruned: { devices: subs.data ?? 0, deliveries: deliveries.data ?? 0 },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'dispatch failed' }, { status: 500 });
  }
}
