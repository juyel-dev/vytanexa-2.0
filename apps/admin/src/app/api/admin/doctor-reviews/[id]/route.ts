import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { parseReviewDecision, parseRevisionId, reviewErrorFor } from '@/lib/doctor-reviews';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/doctor-reviews/:id — body { decision: 'approve' | 'revert', restoreBadge? }.
 * Reviews one flagged doctor self-edit. `revert` puts the flagged fields back to their previous
 * values; `restoreBadge` clears the "registration under review" state. Gate: admin. Audited.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const revisionId = parseRevisionId(params.id);
  if (revisionId === null) return NextResponse.json({ error: 'Invalid change id' }, { status: 400 });

  const input = parseReviewDecision(await request.json().catch(() => null));
  if ('error' in input) return NextResponse.json({ error: input.error }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: before } = await supabase.from('doctor_profile_revisions').select('*').eq('id', revisionId).maybeSingle();
  if (!before) return NextResponse.json({ error: 'Change not found' }, { status: 404 });

  const { data: outcome, error } = await supabase.rpc('admin_review_doctor_revision', {
    p_revision_id: revisionId,
    p_decision: input.decision,
    p_admin_id: guard.session.id,
    p_restore_badge: input.restoreBadge,
  });
  if (error) {
    const known = reviewErrorFor(error.message);
    if (known) return NextResponse.json({ error: known.message }, { status: known.status });
    console.error('admin_review_doctor_revision failed', error.message);
    return NextResponse.json({ error: 'Could not save the review' }, { status: 500 });
  }

  await writeAudit(supabase, guard.session.id, 'update', 'doctor_profile_revision', String(revisionId), {
    before,
    after: { decision: input.decision, restoreBadge: input.restoreBadge },
  });
  return NextResponse.json({ outcome });
}
