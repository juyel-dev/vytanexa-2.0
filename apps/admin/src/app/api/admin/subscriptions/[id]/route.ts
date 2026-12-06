import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { subscriptionUpdateSchema } from '@/lib/validations/subscriptions';

/**
 * PATCH /api/admin/subscriptions/[id] — update status/expires, DELETE cancel.
 * super_admin only.
 */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('super_admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = subscriptionUpdateSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const body = parsed.data;
  const supabase = createServiceRoleClient();
  const { data: existing } = await supabase.from('subscriptions').select('*').eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'সাবস্ক্রিপশন পাওয়া যায়নি' }, { status: 404 });

  const updates: Record<string, unknown> = {};
  if (body.status) updates.status = body.status;
  if (body.expires_at !== undefined) updates.expires_at = body.expires_at ? body.expires_at.toISOString() : null;
  if (body.auto_renew !== undefined) updates.auto_renew = body.auto_renew;

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase.from('subscriptions').update(updates as never).eq('id', params.id);
    if (error) return NextResponse.json({ error: 'আপডেট করা যায়নি: ' + error.message }, { status: 500 });
  }
  await writeAudit(supabase, session.id, 'update', 'subscription', params.id, { before: existing, after: updates });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('super_admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const supabase = createServiceRoleClient();
  const { data: existing } = await supabase.from('subscriptions').select('id').eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'সাবস্ক্রিপশন পাওয়া যায়নি' }, { status: 404 });
  const { error } = await supabase.from('subscriptions').update({ status: 'cancelled' } as never).eq('id', params.id);
  if (error) return NextResponse.json({ error: 'বাতিল করা যায়নি: ' + error.message }, { status: 500 });
  await writeAudit(supabase, session.id, 'update', 'subscription', params.id, { before: existing, after: { status: 'cancelled' } });
  return NextResponse.json({ ok: true });
}
