import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';

const idSchema = z.string().uuid();
const patchSchema = z.object({ handled: z.boolean() });

// Never select `ip_address`: the inbox does not need it and audit snapshots must not copy it.
const COLUMNS = 'id, page_id, block_index, submission_data, submitter_phone, created_at, handled_at, handled_by';

type Row = {
  id: string;
  page_id: string;
  block_index: number;
  submission_data: unknown;
  submitter_phone: string | null;
  created_at: string;
  handled_at: string | null;
  handled_by: string | null;
};

/**
 * PATCH /api/admin/page-submissions/[id] — mark a form submission handled / new again (#118).
 * Marking "handled" keeps the FIRST handler: the UPDATE only touches rows that are still
 * unhandled, so two admins clicking at once do not overwrite each other's name and time.
 * Gate: admin via `requireRoleApi` (real 401/403 for fetch(), not a redirect to /login).
 */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;
  const session = gate.session;

  if (!idSchema.safeParse(params.id).success) return NextResponse.json({ error: 'অবৈধ আইডি' }, { status: 400 });
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'অবৈধ ডেটা' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: existing } = await supabase.from('page_submissions').select(COLUMNS).eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'সাবমিশন পাওয়া যায়নি — রিফ্রেশ করুন' }, { status: 404 });
  const before = existing as unknown as Row;

  const handled = parsed.data.handled;
  if (handled && before.handled_at) return NextResponse.json({ ok: true, unchanged: true, handled_at: before.handled_at });
  if (!handled && !before.handled_at) return NextResponse.json({ ok: true, unchanged: true, handled_at: null });

  const patch = handled
    ? { handled_at: new Date().toISOString(), handled_by: session.id }
    : { handled_at: null, handled_by: null };

  let query = supabase.from('page_submissions').update(patch).eq('id', params.id);
  if (handled) query = query.is('handled_at', null);
  const { data: updated, error } = await query.select('id, handled_at');
  if (error) return NextResponse.json({ error: 'আপডেট করা যায়নি' }, { status: 500 });
  if (!updated || updated.length === 0) {
    // Someone else marked it between our read and write.
    return NextResponse.json({ ok: true, unchanged: true });
  }

  await writeAudit(supabase, session.id, 'update', 'page_submission', params.id, {
    before: { handled_at: before.handled_at, handled_by: before.handled_by },
    after: patch,
  });
  return NextResponse.json({ ok: true, handled_at: patch.handled_at });
}

/**
 * DELETE /api/admin/page-submissions/[id] — hard-delete a submission (spam). The table has no
 * soft-delete column, so the deleted row is kept in the audit log as the `before` snapshot;
 * audit-redact masks the phone, email and name-like values for the `page_submission` entity,
 * so the log does not become a second copy of the visitor's personal data.
 */
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;
  const session = gate.session;

  if (!idSchema.safeParse(params.id).success) return NextResponse.json({ error: 'অবৈধ আইডি' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: existing } = await supabase.from('page_submissions').select(COLUMNS).eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'সাবমিশন পাওয়া যায়নি — রিফ্রেশ করুন' }, { status: 404 });

  const { data: deleted, error } = await supabase.from('page_submissions').delete().eq('id', params.id).select('id');
  if (error) return NextResponse.json({ error: 'মুছে ফেলা যায়নি' }, { status: 500 });
  if (!deleted || deleted.length === 0) return NextResponse.json({ error: 'সাবমিশন পাওয়া যায়নি — রিফ্রেশ করুন' }, { status: 404 });

  await writeAudit(supabase, session.id, 'delete', 'page_submission', params.id, { before: existing });
  return NextResponse.json({ ok: true });
}
