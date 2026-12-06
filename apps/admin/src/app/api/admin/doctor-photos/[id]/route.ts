import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { isUuid } from '@/lib/chamber-photos';
import { approvedPhotoPath, parsePhotoDecision, photoErrorFor } from '@/lib/doctor-photos';

export const dynamic = 'force-dynamic';

const SUBMISSIONS = 'doctor-photo-submissions';
const PUBLIC = 'doctor-photos';

/**
 * POST /api/admin/doctor-photos/:id — body { decision: 'approve' | 'reject', note? }.
 * Approve copies the photo from the private submissions bucket to the public bucket and then
 * sets the doctor's photo (DB function). Gate: admin. Audited.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Invalid photo id' }, { status: 400 });

  const input = parsePhotoDecision(await request.json().catch(() => null));
  if ('error' in input) return NextResponse.json({ error: input.error }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: before } = await supabase.from('doctor_photo_submissions').select('*').eq('id', params.id).maybeSingle();
  if (!before) return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  if (before.status !== 'pending') return NextResponse.json({ error: 'This photo was already decided' }, { status: 409 });

  let photoUrl: string | undefined;
  if (input.decision === 'approve') {
    const dest = approvedPhotoPath(before.doctor_id, before.id);
    const copy = await supabase.storage.from(SUBMISSIONS).copy(before.storage_path, dest, { destinationBucket: PUBLIC });
    // A second attempt after a partial failure finds the object already there; that is fine.
    if (copy.error && !/exist|duplicate/i.test(copy.error.message)) {
      console.error('doctor photo copy failed', copy.error.message);
      return NextResponse.json({ error: 'Could not publish the photo file' }, { status: 502 });
    }
    photoUrl = supabase.storage.from(PUBLIC).getPublicUrl(dest).data.publicUrl;
  }

  const { data: outcome, error } = await supabase.rpc('admin_decide_doctor_photo', {
    p_id: params.id,
    p_decision: input.decision,
    p_admin_id: guard.session.id,
    p_photo_url: photoUrl,
    p_note: input.note ?? undefined,
  });
  if (error) {
    const known = photoErrorFor(error.message);
    if (known) return NextResponse.json({ error: known.message }, { status: known.status });
    console.error('admin_decide_doctor_photo failed', error.message);
    return NextResponse.json({ error: 'Could not save the decision' }, { status: 500 });
  }

  await writeAudit(supabase, guard.session.id, 'update', 'doctor_photo_submission', params.id, {
    before,
    after: { decision: input.decision, note: input.note },
  });
  return NextResponse.json({ outcome });
}
