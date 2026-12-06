import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { summarizeBulk } from '@/lib/answers-moderation';

const schema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['approve', 'reject']),
  /** Internal note only (audit log); never shown to the answer's author. */
  reason: z.string().trim().max(500).optional(),
});

/**
 * POST /api/admin/answers/bulk — human moderation of pending community
 * answers (#129). Mirrors questions/bulk with two deliberate differences:
 *
 *  - The status guard lives IN the UPDATE (`status = 'pending'`,
 *    `deleted_at IS NULL`), so a row another admin or the agent moderated a
 *    moment ago is skipped instead of silently overwritten. The response
 *    reports how many rows were skipped.
 *  - `requireRoleApi` instead of `requireRole`: `requireRole` redirects on
 *    failure, which a `fetch()` follows to /login (200) and the UI would show
 *    a false success toast. `requireRoleApi` returns a real 401/403.
 *
 * `questions.answer_count` is trigger-maintained (trg_answers_recalc fires on
 * `UPDATE OF status`), so approving here updates the public count by itself.
 * Audit entity `answer_bulk` matches the agent path (PR #128).
 */
export async function POST(request: Request) {
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;
  const session = gate.session;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'অবৈধ ডেটা' }, { status: 400 });

  const ids = [...new Set(parsed.data.ids)];
  const { action, reason } = parsed.data;
  const status = action === 'approve' ? 'approved' : 'rejected';
  const supabase = createServiceRoleClient();

  const { data: updated, error } = await supabase
    .from('answers')
    .update({ status } as never)
    .in('id', ids)
    .eq('status', 'pending' as never)
    .is('deleted_at', null)
    .select('id');
  if (error) return NextResponse.json({ error: 'বাল্ক অ্যাকশন করা যায়নি' }, { status: 500 });

  const updatedIds = ((updated ?? []) as { id: string }[]).map((r) => r.id);
  const outcome = summarizeBulk(ids, updatedIds);

  if (outcome.updated === 0) {
    return NextResponse.json(
      { error: 'এই উত্তরগুলো আগেই প্রক্রিয়া করা হয়েছে — রিফ্রেশ করুন', skipped: outcome.skipped },
      { status: 409 }
    );
  }

  // Only rows the guarded UPDATE really changed are audited; they were pending.
  await writeAudit(supabase, session.id, 'update', 'answer_bulk', null, {
    before: updatedIds.map((id) => ({ id, status: 'pending' })),
    after: { ids: updatedIds, action, status, reason: reason ?? undefined },
  });

  return NextResponse.json({ ok: true, updated: outcome.updated, skipped: outcome.skipped });
}
