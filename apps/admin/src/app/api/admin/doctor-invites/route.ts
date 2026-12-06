import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { isUuid } from '@/lib/chamber-photos';
import {
  buildInviteUrl,
  generateInviteToken,
  hashInviteToken,
  inviteExpiry,
  inviteMessage,
  parseInviteDays,
} from '@/lib/doctor-claims';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/doctor-invites — body { doctor_id, days? }. Creates a single-use invite
 * link for a doctor profile that has no owner yet. Any older unused link for the same doctor
 * is revoked, so at most one link is live. The token is returned once and never stored
 * (only its hash). Gate: admin. Audited (without the token).
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;

  const body = (await request.json().catch(() => null)) as { doctor_id?: unknown; days?: unknown } | null;
  if (!body || !isUuid(body.doctor_id)) return NextResponse.json({ error: 'Choose a doctor' }, { status: 400 });
  const days = parseInviteDays(body.days);
  if (days === null) return NextResponse.json({ error: 'Days must be a whole number from 1 to 30' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: doctor } = await supabase
    .from('doctors')
    .select('id, slug, name_translations')
    .eq('id', body.doctor_id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!doctor) return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });

  const { data: owner } = await supabase.from('doctor_accounts').select('doctor_id').eq('doctor_id', doctor.id).maybeSingle();
  if (owner) {
    return NextResponse.json(
      { error: 'This doctor already has an owner. Decide the pending claim instead.' },
      { status: 409 },
    );
  }

  const token = generateInviteToken();
  const expiresAt = inviteExpiry(days);

  await supabase.from('doctor_claim_invites').delete().eq('doctor_id', doctor.id).is('used_at', null);
  const { data: invite, error } = await supabase
    .from('doctor_claim_invites')
    .insert({
      doctor_id: doctor.id,
      token_hash: hashInviteToken(token),
      expires_at: expiresAt.toISOString(),
      created_by: guard.session.id,
    })
    .select('id, doctor_id, expires_at')
    .single();
  if (error || !invite) {
    console.error('doctor invite insert failed', error?.message);
    return NextResponse.json({ error: 'Could not create the invite' }, { status: 500 });
  }

  await writeAudit(supabase, guard.session.id, 'create', 'doctor_invite', invite.id, { after: invite });

  const names = doctor.name_translations as { en?: string; bn?: string } | null;
  const name = names?.en || names?.bn || doctor.slug;
  const url = buildInviteUrl(token, process.env.WEB_APP_URL || 'https://vytanexa-web.vercel.app');
  return NextResponse.json(
    { url, expires_at: invite.expires_at, message: inviteMessage(name, url, days) },
    { status: 201 },
  );
}
