import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { retryPush } from '@/lib/notification-dispatch';

export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST /api/admin/notifications/[id]/retry — re-send push only to devices that failed or were skipped. */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'invalid_id' }, { status: 400 });
  const supabase = createServiceRoleClient();

  const { data: n, error } = await supabase
    .from('notifications')
    .select('id, type, title, body, target_url, target_user_id, is_active, is_draft')
    .eq('id', params.id)
    .in('type', ['general', 'emergency'])
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!n) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (n.is_draft || !n.is_active) return NextResponse.json({ error: 'not_live' }, { status: 409 });

  const outcome = await retryPush(supabase, n);
  if ('blocked' in outcome) return NextResponse.json({ error: outcome.blocked }, { status: 409 });
  if ('error' in outcome) return NextResponse.json({ error: outcome.error }, { status: 500 });
  await writeAudit(supabase, session.id, 'update', 'notification', n.id, { after: { push_retry: outcome } });
  return NextResponse.json(outcome);
}
