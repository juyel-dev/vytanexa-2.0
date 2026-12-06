import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { dispatchDueNotifications } from '@/lib/notification-dispatch';

export const maxDuration = 60;

/** POST /api/admin/notifications/dispatch — send push for scheduled announcements that are due, now. */
export async function POST() {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  try {
    return NextResponse.json(await dispatchDueNotifications(createServiceRoleClient()));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'dispatch failed' }, { status: 500 });
  }
}
