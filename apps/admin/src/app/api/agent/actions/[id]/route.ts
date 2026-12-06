import 'server-only';
import { NextResponse } from 'next/server';
import { requireAgent } from '@/lib/agent-auth';
import { publicAction, type ActionRow } from '@/lib/agent-actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/agent/actions/:id — status/result of one of this token's actions. Scope: read. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireAgent(request, 'read');
  if ('error' in auth) return auth.error;
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'invalid_id' }, { status: 400 });

  const { data } = await auth.agent.db
    .from('agent_actions').select('*').eq('id', params.id).eq('token_id', auth.agent.tokenId).maybeSingle();
  if (!data) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ action: publicAction(data as ActionRow) });
}
