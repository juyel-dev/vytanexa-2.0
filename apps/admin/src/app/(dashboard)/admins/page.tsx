import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { AdminsManager } from '@/components/admins/AdminsManager';

export const dynamic = 'force-dynamic';

/**
 * Admin Users — super_admin only. Lists admin_users from Firestore, allows create/edit/suspend.
 */
export default async function AdminsPage() {
  await requireRole('super_admin');
  const supabase = createServiceRoleClient();

  const { data: admins } = await supabase
    .from('admin_users')
    .select('id, name, email, role, permissions, is_active, last_login_at, created_at')
    .order('created_at');

  const ids = (admins ?? []).map((a) => (a as { id: string }).id).filter(Boolean);
  const { data: users } = ids.length
    ? await supabase.from('users').select('id, email').in('id', ids)
    : { data: [] as { id: string; email: string | null }[] };
  const emailMap = new Map((users ?? []).filter((u) => u.email).map((u) => [u.id, u.email!]));

  const enriched = (admins ?? []).map((a) => {
    const row = a as { id: string; email?: string | null };
    return {
      ...(a as object),
      email: row.email || emailMap.get(row.id) || '—',
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">অ্যাডমিন ও রোল</h1>
        <p className="mt-1 text-admin-body text-neutral-500">শুধু super_admin — নতুন অ্যাডমিন যোগ, রোল পরিবর্তন, সাসপেন্ড।</p>
      </div>
      <AdminsManager admins={enriched as never} />
    </div>
  );
}
