import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAgent } from '@/lib/agent-auth';
import { proposeAction, publicAction, type ActionRow } from '@/lib/agent-actions';

const proposeSchema = z.object({
  operation: z.string().min(3).max(80),
  id: z.string().uuid().optional(),
  body: z.unknown().optional(),
  summary: z.string().trim().min(5).max(500),
});

/**
 * POST /api/agent/actions — propose an admin operation. Scope: propose.
 *   200 {status:'executed'|'failed', action}  the token has `allow` for it
 *   202 {status:'pending_approval', action}   waiting for a human
 * `summary` (why) is required so the approver sees the intent.
 */
export async function POST(request: Request) {
  const auth = await requireAgent(request, 'propose');
  if ('error' in auth) return auth.error;

  let json: unknown;
  try { json = await request.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const parsed = proposeSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: 'invalid_request', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });

  const result = await proposeAction(auth.agent, parsed.data);
  if (!result.ok) return NextResponse.json({ error: result.error, detail: result.detail }, { status: result.httpStatus });

  return NextResponse.json(
    {
      status: result.status,
      reused_existing_pending: result.reused ?? false,
      action: publicAction(result.action),
      next:
        result.status === 'pending_approval'
          ? `A human must approve this in the admin panel (Agent → Approvals)${
              result.action.tier === 'critical' ? ' — this is a critical operation: only a super_admin can approve it' : ''
            }. Poll get_action_status; do not retry.`
          : undefined,
    },
    { status: result.status === 'pending_approval' ? 202 : 200 }
  );
}

/** GET /api/agent/actions?status=&limit= — this token's own recent actions. Scope: read. */
export async function GET(request: Request) {
  const auth = await requireAgent(request, 'read');
  if ('error' in auth) return auth.error;
  const url = new URL(request.url);
  const status = url.searchParams.get('status');
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') ?? '20', 10) || 20, 1), 50);

  let q = auth.agent.db
    .from('agent_actions').select('*').eq('token_id', auth.agent.tokenId)
    .order('created_at', { ascending: false }).limit(limit);
  if (status && /^[a-z]+$/.test(status)) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: 'query_failed' }, { status: 500 });
  const actions = ((data ?? []) as ActionRow[]).map(publicAction);
  return NextResponse.json({ count: actions.length, actions });
}
