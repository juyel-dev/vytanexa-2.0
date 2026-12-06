import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { PhotosManager, type PhotoRow } from '@/components/doctor-photos/PhotosManager';
import { COPY } from '@/components/doctor-photos/copy';

export const dynamic = 'force-dynamic';

const PER_PAGE = 50;
const SUBMISSIONS = 'doctor-photo-submissions';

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
  const { data: doctors } = doctorIds.length
    ? await supabase.from('doctors').select('id, slug, name_translations, photo_url').in('id', doctorIds)
    : { data: [] as { id: string; slug: string; name_translations: unknown; photo_url: string | null }[] };
  const doctorById = new Map((doctors ?? []).map((d) => [d.id, d]));

  const emails = new Map<string, string>();
  const signed = new Map<string, string>();
  await Promise.all(
    (subs ?? []).map(async (s) => {
      const [{ data: u }, { data: url }] = await Promise.all([
        emails.has(s.user_id) ? Promise.resolve({ data: null }) : supabase.auth.admin.getUserById(s.user_id),
        supabase.storage.from(SUBMISSIONS).createSignedUrl(s.storage_path, 3600),
      ]);
      if (u?.user?.email) emails.set(s.user_id, u.user.email);
      if (url?.signedUrl) signed.set(s.id, url.signedUrl);
    }),
  );

  const rows: PhotoRow[] = (subs ?? []).map((s) => {
    const d = doctorById.get(s.doctor_id);
    const names = d?.name_translations as { en?: string; bn?: string } | null | undefined;
    return {
      id: s.id,
      status: s.status,
      createdAt: s.created_at,
      doctorName: names?.en || names?.bn || d?.slug || 'Unknown doctor',
      uploaderEmail: emails.get(s.user_id) ?? null,
      newUrl: signed.get(s.id) ?? null,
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
