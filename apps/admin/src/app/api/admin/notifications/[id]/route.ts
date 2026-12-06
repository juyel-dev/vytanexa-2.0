import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { notificationUpdateSchema } from '@/lib/validations/polls';
import { sendAndRecordPush, type PushOutcome } from '@/lib/notification-dispatch';
import { deliveryState, expiryAfterPublish, resolveSend } from '@/lib/notification-schedule';

export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = {
  id: string; type: string; title: string; body: string; target_url: string | null; target_user_id: string | null;
  show_as_banner: boolean; is_active: boolean; is_draft: boolean; publish_at: string | null; expires_at: string | null;
  push_dispatched_at: string | null;
};

async function load(id: string) {
  const supabase = createServiceRoleClient();
  const { data } = await supabase.from('notifications').select('*').eq('id', id).maybeSingle();
  return { supabase, row: (data as unknown as Row | null) };
}

/**
 * PATCH /api/admin/notifications/[id] — edit a broadcast or act on it.
 *   action 'publish_now'  : draft/scheduled -> live now (push is sent if it was never sent)
 *   action 'expire_now'   : stop showing it immediately
 *   otherwise             : change only the fields sent (title, body, url, banner, active, expiry, publish time)
 * Editing text changes what users see in the app; a push already delivered to a device is not recalled.
 * Personal (system or per-user) notifications are not editable here.
 */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'অবৈধ আইডি' }, { status: 400 });
  const parsed = notificationUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const input = parsed.data;

  const { supabase, row } = await load(params.id);
  if (!row) return NextResponse.json({ error: 'নোটিফিকেশন পাওয়া যায়নি' }, { status: 404 });
  if (row.type === 'personal') return NextResponse.json({ error: 'ব্যক্তিগত নোটিফিকেশন সম্পাদনা করা যায় না' }, { status: 400 });

  const updates: Record<string, unknown> = {};
  let publishNow = false;

  if (input.action === 'publish_now') {
    updates.is_draft = false;
    updates.publish_at = null;
    updates.is_active = true;
    publishNow = true;
  } else if (input.action === 'expire_now') {
    updates.expires_at = new Date().toISOString();
  }

  if (input.title !== undefined) updates.title = input.title;
  if (input.body !== undefined) updates.body = input.body;
  if (input.target_url !== undefined) updates.target_url = input.target_url || null;
  if (input.show_as_banner !== undefined) updates.show_as_banner = input.show_as_banner;
  if (input.is_active !== undefined && !input.action) updates.is_active = input.is_active;

  if (input.publish_at !== undefined && !input.action) {
    // Rescheduling is only meaningful before anything was pushed.
    if (row.push_dispatched_at) return NextResponse.json({ error: 'ইতিমধ্যে পাঠানো ঘোষণার সময় বদলানো যায় না' }, { status: 400 });
    if (input.publish_at === null) {
      updates.publish_at = null;
    } else {
      const r = resolveSend('schedule', input.publish_at as Date);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      updates.publish_at = r.publish_at;
    }
  }

  if (input.expires_at !== undefined && !input.action) {
    updates.expires_at = input.expires_at ? (input.expires_at as Date).toISOString() : null;
  }
  if (updates.expires_at && input.action !== 'expire_now') {
    const publishAt = (updates.publish_at ?? row.publish_at) as string | null;
    const err = expiryAfterPublish(new Date(updates.expires_at as string), publishAt ? new Date(publishAt) : null);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
  }

  if (Object.keys(updates).length === 0) return NextResponse.json({ error: 'কিছু বদলানোর নেই' }, { status: 400 });

  const { data: updated, error } = await supabase.from('notifications').update(updates as never).eq('id', row.id).select().single();
  if (error || !updated) return NextResponse.json({ error: 'আপডেট ব্যর্থ: ' + (error?.message ?? '') }, { status: 500 });
  await writeAudit(supabase, session.id, input.action === 'publish_now' ? 'publish' : 'update', 'notification', row.id, { before: row, after: updated });

  let push: PushOutcome | null = null;
  if (publishNow && !row.push_dispatched_at) {
    const u = updated as unknown as Row;
    if (deliveryState(u) === 'live') push = await sendAndRecordPush(supabase, u);
  }
  return NextResponse.json({ notification: updated, push });
}

/** DELETE /api/admin/notifications/[id] — remove a broadcast (users' read marks go with it). Audited with the full before-image. */
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'অবৈধ আইডি' }, { status: 400 });
  const { supabase, row } = await load(params.id);
  if (!row) return NextResponse.json({ error: 'নোটিফিকেশন পাওয়া যায়নি' }, { status: 404 });
  if (row.type === 'personal') return NextResponse.json({ error: 'ব্যক্তিগত নোটিফিকেশন মোছা যায় না' }, { status: 400 });

  const { error } = await supabase.from('notifications').delete().eq('id', row.id);
  if (error) return NextResponse.json({ error: 'মোছা যায়নি: ' + error.message }, { status: 500 });
  await writeAudit(supabase, session.id, 'delete', 'notification', row.id, { before: row });
  return NextResponse.json({ success: true });
}
