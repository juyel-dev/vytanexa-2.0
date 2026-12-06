import 'server-only';
import { NextResponse } from 'next/server';
import { requireAgent } from '@/lib/agent-auth';
import { catalogFor } from '@/lib/agent-actions';
import { describeFields } from '@/lib/agent-operations';

/**
 * GET /api/agent/operations — the operations this token may propose, with the
 * mode it has for each:
 *   allow    runs immediately (on behalf of the token owner)
 *   approve  queued until a human approves/declines it in the admin panel
 *   deny     rejected
 * Scope: read.
 */
export async function GET(request: Request) {
  const auth = await requireAgent(request, 'read');
  if ('error' in auth) return auth.error;
  const { agent } = auth;

  const catalog = await catalogFor(agent.db, agent.tokenId);
  return NextResponse.json({
    can_propose: agent.scopes.includes('propose'),
    operations: catalog.map(({ operation: o, mode }) => ({
      operation: o.id,
      summary: o.summary,
      tier: o.tier,
      mode,
      method: o.method,
      needs_id: o.requiresId,
      needs_super_admin_approval: o.minApproverRole === 'super_admin',
      // A key that is forbidden here (e.g. verification_status) is not offered as a body field.
      body_fields: describeFields(o.schema)?.filter((f) => !o.forbiddenKeys?.includes(f.name)),
      body_hint: o.bodyHint,
      forbidden_fields: o.forbiddenKeys,
      only_fields: o.onlyKeys,
    })),
  });
}
