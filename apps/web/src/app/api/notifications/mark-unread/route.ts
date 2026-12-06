import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getT } from '@vytanexa/i18n/server';

/** POST /api/notifications/mark-unread — signed-in users only (guests use localStorage client-side). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const t = await getT('validation');
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ success: true });

  const body = await request.json().catch(() => null);
  const notificationId = body?.notificationId;
  if (typeof notificationId !== 'string' || !UUID_RE.test(notificationId)) {
    return NextResponse.json({ error: t('generic.incompleteData') }, { status: 400 });
  }

  const { error } = await supabase
    .from('notification_reads')
    .delete()
    .eq('user_id', user.id)
    .eq('notification_id', notificationId);
  if (error) {
    console.error('mark-unread failed:', error.message);
    return NextResponse.json({ error: t('generic.somethingWrong') }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
