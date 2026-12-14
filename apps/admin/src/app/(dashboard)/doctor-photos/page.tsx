import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { PhotosManager, type PhotoRow } from '@/components/doctor-photos/PhotosManager';
import { COPY } from '@/components/doctor-photos/copy';

export const dynamic = 'force-dynamic';

const PER_PAGE = 50;

export default async function DoctorPhotosPage({ searchParams }: { searchParams: { status?: string } }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();
  const status = searchParams.status === 'decided' ? 'decided' : 'pending';

  const [{ count: pendingCount }, { count: decidedCount }] = await Promise.all([
    supabase.from('doctor_photo_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('doctor_photo_submissions').select('id', { count: 'exact', head: true }).in('status', ['approved', 'rejected']),
  ]);

  let query = supabase.from('doctor_photo_submissions').select('*');
  query = status === 'pending' ? query.eq('status', 'pending') : query.in('status', ['approved', 'rejected']);
  const { data: subs, error } = await query.order('created_at', { ascending: status === 'pending' }).limit(PER_PAGE);
  if (error) {
    return (
      <div className="rounded-lg border border-emergency-200 bg-emergency-50 p-6 text-admin-body text-emergency-700">
        Could not load photos: {error.message}
      </div>
    );
  }

  const doctorIds = [...new Set((subs ?? []).map((s) => s.doctor_id))];
  const userIds = [...new Set((subs ?? []).map((s) => s.user_id))];
  const [{ data: doctors }, { data: users }] = await Promise.all([
    doctorIds.length
      ? supabase.from('doctors').select('id, slug, name_translations, photo_url').in('id', doctorIds)
      : Promise.resolve({ data: [] as { id: string; slug: string; name_translations: unknown; photo_url: string | null }[] }),
    userIds.length
      ? supabase.from('users').select('id, email').in('id', userIds)
      : Promise.resolve({ data: [] as { id: string; email: string | null }[] }),
  ]);
  const doctorById = new Map((doctors ?? []).map((d) => [d.id, d]));
  const emails = new Map((users ?? []).filter((u) => u.email).map((u) => [u.id, u.email!]));

  const rows: PhotoRow[] = (subs ?? []).map((s) => {
    const d = doctorById.get(s.doctor_id);
    const names = d?.name_translations as { en?: string; bn?: string } | null | undefined;
    // TODO(storage): Resolve private Firebase Storage signed URLs when upgraded to Blaze plan.
    const newUrl = /^https:\/\//i.test(s.storage_path) ? s.storage_path : null;
    return {
      id: s.id,
      status: s.status,
      createdAt: s.created_at,
      doctorName: names?.en || names?.bn || d?.slug || 'Unknown doctor',
      uploaderEmail: emails.get(s.user_id) ?? null,
      newUrl,
      currentUrl: d?.photo_url ?? null,
      note: s.decision_note,
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">{COPY.title}</h1>
        <p className="mt-1 text-admin-body text-neutral-500">{COPY.subtitle}</p>
      </div>
      <PhotosManager rows={rows} status={status} counts={{ pending: pendingCount ?? 0, decided: decidedCount ?? 0 }} />
    </div>
  );
}
