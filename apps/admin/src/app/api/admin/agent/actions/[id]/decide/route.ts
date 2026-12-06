import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { decideAction } from '@/lib/agent-actions';
import { isSameOrigin } from '@/lib/same-origin';
import type { SupabaseClient } from '@supabase/supabase-js';

const schema = z.object({
  decision: z.enum(['approve', 'decline']),
  note: z.string().trim().max(500).optional(),
  acknowledge_stale: z.boolean().optional(),
});

/**
 * POST /api/admin/agent/actions/[id]/decide — a HUMAN approves or declines a
 * proposed agent action. Cookie session only (agents use bearer tokens and
 * cannot reach this route). Approving runs the real admin handler under the
 * approver's own role; critical operations need a super_admin.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const result = await decideAction(db, params.id, parsed.data.decision, gate.session, parsed.data.note, parsed.data.acknowledge_stale === true);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.httpStatus });

  await writeAudit(db as never, gate.session.id, 'update', 'agent_action', params.id, {
    after: { decision: parsed.data.decision, status: result.action.status, operation: result.action.operation, note: parsed.data.note ?? null, acknowledged_stale: parsed.data.acknowledge_stale === true },
  });
  return NextResponse.json({ ok: true, status: result.action.status, result_status: result.action.result_status, result: result.action.result });
}
