import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { notificationCreateSchema } from '@/lib/validations/polls';
import { sendAndRecordPush, type PushOutcome } from '@/lib/notification-dispatch';
import { expiryAfterPublish, resolveSend } from '@/lib/notification-schedule';

// Push fan-out happens inside this request; allow the longest serverless window.
export const maxDuration = 60;

/**
 * POST /api/admin/notifications — send broadcast (A11).
 * Types: general/emergency are broadcasts; personal requires target_user_id.
 * mode: 'now' (visible + push immediately), 'draft' (saved, hidden) or 'schedule' (visible at publish_at;
 * push is sent by the dispatcher once due).
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = notificationCreateSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const body = parsed.data;
  const supabase = createServiceRoleClient();

  if (body.type === 'personal' && !body.target_user_id) {
    return NextResponse.json({ error: 'personal নোটিফিকেশনে target_user_id বাধ্যতামূলক' }, { status: 400 });
  }

  const send = resolveSend(body.mode, (body.publish_at as Date | null) ?? null);
  if (!send.ok) return NextResponse.json({ error: send.error }, { status: 400 });
  if (body.type === 'personal' && body.mode !== 'now') {
    return NextResponse.json({ error: 'ব্যক্তিগত নোটিফিকেশন সঙ্গে সঙ্গে যায়; ড্রাফট বা শিডিউল নয়' }, { status: 400 });
  }
  const expiryError = expiryAfterPublish((body.expires_at as Date | null) ?? null, send.publish_at ? new Date(send.publish_at) : null);
  if (expiryError) return NextResponse.json({ error: expiryError }, { status: 400 });

  const { data: created, error } = await supabase
    .from('notifications')
    .insert({
      type: body.type,
      title: body.title.trim(),
      body: body.body.trim(),
      target_url: body.target_url || null,
      target_user_id: body.target_user_id ?? null,
      show_as_banner: body.show_as_banner ?? false,
      expires_at: body.expires_at ? (body.expires_at as Date).toISOString() : null,
      is_active: body.is_active ?? true,
      is_draft: send.is_draft,
      publish_at: send.publish_at,
      created_by: session.id,
    } as never)
    .select()
    .single();

  if (error || !created) return NextResponse.json({ error: 'নোটিফিকেশন পাঠানো যায়নি: ' + (error?.message ?? '') }, { status: 500 });
  await writeAudit(supabase, session.id, 'create', 'notification', (created as { id: string }).id, { after: created });

  // Web Push only for broadcasts that are live right now. Drafts send nothing; scheduled ones are
  // pushed by the dispatcher when due. A push failure must never fail the (already saved) notification.
  const n = created as { id: string; type: string; title: string; body: string; target_url: string | null; target_user_id: string | null; is_active: boolean; expires_at: string | null };
  let push: PushOutcome = { configured: false };
  const live = body.mode === 'now' && n.is_active && (!n.expires_at || new Date(n.expires_at).getTime() > Date.now());
  if (live) push = await sendAndRecordPush(supabase, n);
  return NextResponse.json({ notification: created, push, mode: body.mode }, { status: 201 });
}
