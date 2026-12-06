import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { isUuid } from '@/lib/chamber-photos';
import { claimErrorFor, parseDecision } from '@/lib/doctor-claims';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/doctor-claims/:id — body { decision: 'approve' | 'reject', note?, replace? }.
 * Approve links the claimant to the doctor profile atomically (DB function). If the profile
 * already has an owner the call is refused unless `replace` is true (explicit transfer).
 * Gate: admin. Audited.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Invalid claim id' }, { status: 400 });

  const input = parseDecision(await request.json().catch(() => null));
  if ('error' in input) return NextResponse.json({ error: input.error }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: before } = await supabase.from('doctor_claims').select('*').eq('id', params.id).maybeSingle();
  if (!before) return NextResponse.json({ error: 'Claim not found' }, { status: 404 });

  const { data: outcome, error } = await supabase.rpc('admin_decide_doctor_claim', {
    p_claim_id: params.id,
    p_decision: input.decision,
    p_admin_id: guard.session.id,
    p_note: input.note ?? undefined,
    p_replace: input.replace,
  });
  if (error) {
    const known = claimErrorFor(error.message);
    if (known) return NextResponse.json({ error: known.message }, { status: known.status });
    console.error('admin_decide_doctor_claim failed', error.message);
    return NextResponse.json({ error: 'Could not save the decision' }, { status: 500 });
  }

  const { data: after } = await supabase.from('doctor_claims').select('*').eq('id', params.id).maybeSingle();
  await writeAudit(supabase, guard.session.id, 'update', 'doctor_claim', params.id, {
    before,
    after: { ...(after ?? {}), transfer: input.replace && outcome === 'approved' },
  });
  return NextResponse.json({ outcome });
}
