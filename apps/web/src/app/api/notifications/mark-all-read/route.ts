import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getFirebaseServerUser } from '@/lib/auth-server';
import { getT } from '@vytanexa/i18n/server';

/** POST /api/notifications/mark-all-read — "সব পড়া হয়েছে" bulk action, signed-in users only. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const t = await getT('validation');
  const user = await getFirebaseServerUser();

  if (!user) {
    return NextResponse.json({ success: true }); // guest handles this entirely client-side
  }
  const supabase = createClient();

  const body = await request.json().catch(() => null);
  const notificationIds: unknown = body?.notificationIds;
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) {
    return NextResponse.json({ success: true });
  }
  // TODO.md Phase 9.3b: the client sends the loaded ids in batches of
  // MARK_READ_BATCH (50), so a real client can never hit this — this is just a floor against a crafted request sending
  // an unbounded array. The notification_id FK (ON DELETE CASCADE)
  // already rejects anything that isn't a real notification, so junk
  // ids were never actually insertable; this only caps request size.
  if (notificationIds.length > 50) {
    return NextResponse.json({ error: t('generic.tooManyItems') }, { status: 400 });
  }

  const valid = notificationIds.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id));
  if (valid.length === 0) return NextResponse.json({ success: true });
  const rows = valid.map((id) => ({ notification_id: id, user_id: user.id }));

  const { error } = await supabase
    .from('notification_reads')
    .upsert(rows, { onConflict: 'user_id,notification_id', ignoreDuplicates: true });

  if (error) {
    console.error('mark-all-read failed:', error.message);
    return NextResponse.json({ error: t('generic.somethingWrong') }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
