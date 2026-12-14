import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { CLAIM_STATUSES } from '@/lib/doctor-claims';
import { ClaimsManager, type ClaimRow } from '@/components/doctor-claims/ClaimsManager';
import { InvitePanel } from '@/components/doctor-claims/InvitePanel';
import { COPY } from '@/components/doctor-claims/copy';

export const dynamic = 'force-dynamic';

const PER_PAGE = 50;

export default async function DoctorClaimsPage({ searchParams }: { searchParams: { status?: string } }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();

  const status = (CLAIM_STATUSES as readonly string[]).includes(searchParams.status ?? '') ? searchParams.status! : 'pending';

  const counts: Record<string, number> = {};
  await Promise.all(
    CLAIM_STATUSES.map(async (s) => {
      const { count } = await supabase.from('doctor_claims').select('id', { count: 'exact', head: true }).eq('status', s);
      counts[s] = count ?? 0;
    }),
  );

  const { data: claims, error } = await supabase
    .from('doctor_claims')
    .select('*')
    .eq('status', status)
    .order('created_at', { ascending: status === 'pending' })
    .limit(PER_PAGE);
  if (error) {
    return (
      <div className="rounded-lg border border-emergency-200 bg-emergency-50 p-6 text-admin-body text-emergency-700">
        Could not load claims: {error.message}
      </div>
    );
  }

  const doctorIds = [...new Set((claims ?? []).map((c) => c.doctor_id))];
  const [{ data: doctors }, { data: owners }] = await Promise.all([
    doctorIds.length
      ? supabase.from('doctors').select('id, slug, name_translations, registration_no, registration_council').in('id', doctorIds)
      : Promise.resolve({ data: [] as never[] }),
    doctorIds.length
      ? supabase.from('doctor_accounts').select('doctor_id').in('doctor_id', doctorIds)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const doctorById = new Map((doctors ?? []).map((d) => [d.id, d]));
  const ownedIds = new Set((owners ?? []).map((o) => o.doctor_id));

  const userIds = [...new Set((claims ?? []).map((c) => c.user_id))];
  const { data: users } = userIds.length
    ? await supabase.from('users').select('id, email').in('id', userIds)
    : { data: [] as { id: string; email: string | null }[] };
  const emails = new Map((users ?? []).filter((u) => u.email).map((u) => [u.id, u.email!]));

  const rows: ClaimRow[] = (claims ?? []).map((c) => {
    const d = doctorById.get(c.doctor_id);
    const names = d?.name_translations as { en?: string; bn?: string } | null | undefined;
    return {
      id: c.id,
      status: c.status,
      createdAt: c.created_at,
      decidedAt: c.decided_at,
      decisionNote: c.decision_note,
      note: c.note,
      registrationGiven: c.registration_no_given,
      claimantEmail: emails.get(c.user_id) ?? null,
      doctorSlug: d?.slug ?? '',
      doctorName: names?.en || names?.bn || d?.slug || 'Unknown doctor',
      registrationOnFile: d ? [d.registration_council, d.registration_no].filter(Boolean).join(' ') || null : null,
      registrationNoOnFile: d?.registration_no ?? null,
      hasOwner: ownedIds.has(c.doctor_id),
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">{COPY.title}</h1>
        <p className="mt-1 text-admin-body text-neutral-500">{COPY.subtitle}</p>
      </div>
      <InvitePanel />
      <ClaimsManager rows={rows} status={status} counts={counts} />
    </div>
  );
}
