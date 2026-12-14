import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { adminCreateSchema } from '@/lib/validations/admins';

/**
 * POST /api/admin/admins — create new admin (super_admin only).
 * Stores the operator's Google email and role in Firestore `admin_users`
 * so they can sign in with Google Sign-In immediately (no paid invite email required).
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('super_admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = adminCreateSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const { name, role, permissions } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();
  const supabase = createServiceRoleClient();

  // only super_admin can create another super_admin (prevent escalation)
  if (role === 'super_admin' && session.role !== 'super_admin') {
    return NextResponse.json({ error: 'শুধু super_admin অন্য super_admin তৈরি করতে পারেন' }, { status: 403 });
  }

  const { data: existingAdmin } = await supabase
    .from('admin_users')
    .select('id')
    .eq('email', email)
    .maybeSingle();
  if (existingAdmin) {
    return NextResponse.json({ error: 'এই ইমেইলের অ্যাডমিন আগেই যোগ করা হয়েছে' }, { status: 409 });
  }

  const { data: existingUser } = await supabase
    .from('users')
    .select('id')
    .eq('email', email)
    .maybeSingle();

  const userId = existingUser?.id || crypto.randomUUID();

  const { data: adminRow, error: adminErr } = await supabase
    .from('admin_users')
    .insert({
      id: userId,
      name: name.trim(),
      email,
      role,
      permissions: permissions ?? {},
      is_active: true,
    } as never)
    .select()
    .single();

  if (adminErr) {
    return NextResponse.json({ error: 'অ্যাডমিন রো তৈরি করা যায়নি: ' + adminErr.message }, { status: 500 });
  }

  await writeAudit(supabase, session.id, 'create', 'admin_user', userId, { after: adminRow });
  return NextResponse.json({ admin: adminRow, email }, { status: 201 });
}
