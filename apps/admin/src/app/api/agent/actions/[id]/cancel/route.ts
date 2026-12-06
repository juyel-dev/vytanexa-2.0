import 'server-only';
import { NextResponse } from 'next/server';
import { requireAgent } from '@/lib/agent-auth';
import { cancelAction, publicAction } from '@/lib/agent-actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST /api/agent/actions/:id/cancel — withdraw a still-pending proposal. Scope: propose. */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireAgent(request, 'propose');
  if ('error' in auth) return auth.error;
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'invalid_id' }, { status: 400 });
  const result = await cancelAction(auth.agent, params.id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  return NextResponse.json({ action: publicAction(result.action) });
}
