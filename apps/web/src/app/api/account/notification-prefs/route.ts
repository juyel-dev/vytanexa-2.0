import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getFirebaseServerUser } from '@/lib/auth-server';
import { notificationPrefsUpdateSchema } from '@/lib/validations/account';
import { getT } from '@vytanexa/i18n/server';

/**
 * PATCH /api/account/notification-prefs — VYTANEXA-BLUEPRINT.md § S18
 * "Notification Toggles": "Granular opt-out for non-critical
 * notification types." `emergency` is deliberately rejected here even
 * if sent — non-togglable by design ("a locked/disabled switch state
 * communicates this is a safety broadcast, not marketing"), enforced
 * server-side too, not just as a disabled UI control a determined
 * client could bypass.
 */
export async function PATCH(request: NextRequest) {
  const t = await getT('validation');
  const tCommon = await getT('common');
  const user = await getFirebaseServerUser();

  if (!user) {
    return NextResponse.json({ error: tCommon('signIn') }, { status: 401 });
  }

  const supabase = createClient();

  // Malformed JSON used to throw -> unhandled 500.
  const body = await request.json().catch(() => null);
  const parsed = notificationPrefsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: t('generic.invalidData') }, { status: 400 });
  }
  const { general, articles } = parsed.data;

  const { data: current } = await supabase
    .from('users')
    .select('notification_prefs')
    .eq('id', user.id)
    .single();

  const prefs = (current?.notification_prefs as Record<string, boolean>) ?? {};
  const updated = {
    ...prefs,
    ...(general !== undefined && { general: !!general }),
    ...(articles !== undefined && { articles: !!articles }),
    emergency: true, // always-on, never accepted from the client
  };

  const { error } = await supabase
    .from('users')
    .update({ notification_prefs: updated })
    .eq('id', user.id);

  if (error) {
    console.error('notification prefs update failed:', error.message);
    return NextResponse.json({ error: t('account.updateFailed') }, { status: 500 });
  }

  return NextResponse.json({ success: true, notification_prefs: updated });
}
