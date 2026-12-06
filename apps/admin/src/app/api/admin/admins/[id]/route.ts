import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { adminUpdateSchema } from '@/lib/validations/admins';
import { lockoutProblem } from '@/lib/admin-lockout';

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('super_admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = adminUpdateSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const body = parsed.data;
  const supabase = createServiceRoleClient();
  const id = params.id;

  const { data: existing } = await supabase.from('admin_users').select('*').eq('id', id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'অ্যাডমিন পাওয়া যায়নি' }, { status: 404 });

  // Lockout guards: no self role change / self deactivation, and never remove the last active super_admin.
  const { count: others, error: countError } = await supabase
    .from('admin_users')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'super_admin')
    .eq('is_active', true)
    .neq('id', id);
  if (countError || others === null) return NextResponse.json({ error: 'যাচাই করা যায়নি — আবার চেষ্টা করুন' }, { status: 500 });
  const blocked = lockoutProblem({
    actorId: session.id,
    targetId: id,
    existing: { role: existing.role, is_active: existing.is_active },
    change: { role: body.role, is_active: body.is_active },
    otherActiveSuperAdmins: others,
  });
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });

  // only super_admin can set super_admin role
  if (body.role === 'super_admin' && session.role !== 'super_admin') {
    return NextResponse.json({ error: 'শুধু super_admin অন্য super_admin সেট করতে পারেন' }, { status: 403 });
  }

  const updates: Record<string, unknown> = {};
  if (body.name !== undefined) updates.name = body.name.trim();
  if (body.role !== undefined) updates.role = body.role;
  if (body.permissions !== undefined) updates.permissions = body.permissions as never;
  if (body.is_active !== undefined) updates.is_active = body.is_active;

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase.from('admin_users').update(updates as never).eq('id', id);
    if (error) return NextResponse.json({ error: 'আপডেট করা যায়নি: ' + error.message }, { status: 500 });
  }

  const { data: updated } = await supabase.from('admin_users').select('*').eq('id', id).maybeSingle();
  await writeAudit(supabase, session.id, 'update', 'admin_user', id, { before: existing, after: updated });
  return NextResponse.json({ admin: updated });
}
