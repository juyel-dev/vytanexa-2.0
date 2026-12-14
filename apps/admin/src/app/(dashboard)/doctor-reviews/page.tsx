import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { changeLines } from '@/lib/doctor-reviews';
import { ReviewsManager, type ReviewRow } from '@/components/doctor-reviews/ReviewsManager';
import { COPY } from '@/components/doctor-reviews/copy';

export const dynamic = 'force-dynamic';

const PER_PAGE = 50;

export default async function DoctorReviewsPage({ searchParams }: { searchParams: { status?: string } }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();
  const status = searchParams.status === 'reviewed' ? 'reviewed' : 'pending';

  const base = () => supabase.from('doctor_profile_revisions').select('id', { count: 'exact', head: true }).eq('needs_review', true);
  const [{ count: pendingCount }, { count: reviewedCount }] = await Promise.all([
    base().is('reviewed_at', null),
    base().not('reviewed_at', 'is', null),
  ]);

  let query = supabase.from('doctor_profile_revisions').select('*').eq('needs_review', true);
  query = status === 'pending' ? query.is('reviewed_at', null) : query.not('reviewed_at', 'is', null);
  const { data: revisions, error } = await query.order('created_at', { ascending: status === 'pending' }).limit(PER_PAGE);
  if (error) {
    return (
      <div className="rounded-lg border border-emergency-200 bg-emergency-50 p-6 text-admin-body text-emergency-700">
        Could not load changes: {error.message}
      </div>
    );
  }

  const doctorIds = [...new Set((revisions ?? []).map((r) => r.doctor_id))];
  const { data: doctors } = doctorIds.length
    ? await supabase.from('doctors').select('id, slug, name_translations, registration_unverified').in('id', doctorIds)
    : { data: [] as { id: string; slug: string; name_translations: unknown; registration_unverified: boolean }[] };
  const doctorById = new Map((doctors ?? []).map((d) => [d.id, d]));

  const actorIds = [...new Set((revisions ?? []).map((r) => r.actor_user_id).filter((v): v is string => !!v))];
  const { data: users } = actorIds.length
    ? await supabase.from('users').select('id, email').in('id', actorIds)
    : { data: [] as { id: string; email: string | null }[] };
  const emails = new Map((users ?? []).filter((u) => u.email).map((u) => [u.id, u.email!]));

  const rows: ReviewRow[] = (revisions ?? []).map((r) => {
    const d = doctorById.get(r.doctor_id);
    const names = d?.name_translations as { en?: string; bn?: string } | null | undefined;
    const { lines, badgeRemoved } = changeLines(r.changes);
    return {
      id: r.id,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
      doctorName: names?.en || names?.bn || d?.slug || 'Unknown doctor',
      doctorSlug: d?.slug ?? '',
      actorEmail: r.actor_user_id ? (emails.get(r.actor_user_id) ?? null) : null,
      lines,
      badgeRemoved,
      badgeStillRemoved: d?.registration_unverified === true,
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">{COPY.title}</h1>
        <p className="mt-1 text-admin-body text-neutral-500">{COPY.subtitle}</p>
      </div>
      <ReviewsManager rows={rows} status={status} counts={{ pending: pendingCount ?? 0, reviewed: reviewedCount ?? 0 }} />
    </div>
  );
}
