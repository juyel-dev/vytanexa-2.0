import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { getOperation } from '@/lib/agent-operations';
import { isSameOrigin } from '@/lib/same-origin';

const schema = z.object({
  token_id: z.string().uuid(),
  operation: z.string().min(3).max(80),
  mode: z.enum(['allow', 'approve', 'deny']),
  /** Max auto-allowed runs per UTC day (only with mode=allow); null = unlimited. */
  daily_limit: z.number().int().min(1).max(1000).nullable().optional(),
});

/**
 * PUT — set what a token may do with one operation (super_admin).
 * `allow` is refused for critical operations. `approve` is the default, so it
 * is stored as "no row".
 */
export async function PUT(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  const gate = await requireRoleApi('super_admin');
  if ('error' in gate) return gate.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

  const operation = getOperation(parsed.data.operation);
  if (!operation) return NextResponse.json({ error: 'Unknown operation' }, { status: 404 });
  if (parsed.data.mode === 'allow' && operation.tier === 'critical') {
    return NextResponse.json({ error: 'Critical operations can never run automatically' }, { status: 400 });
  }

  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const { data: token } = await db.from('agent_tokens').select('id').eq('id', parsed.data.token_id).maybeSingle();
  if (!token) return NextResponse.json({ error: 'Token not found' }, { status: 404 });

  const { data: before } = await db.from('agent_grants').select('mode').eq('token_id', parsed.data.token_id).eq('operation', operation.id).maybeSingle();

  if (parsed.data.mode === 'approve') {
    await db.from('agent_grants').delete().eq('token_id', parsed.data.token_id).eq('operation', operation.id);
  } else {
    const { error } = await db.from('agent_grants').upsert(
      { token_id: parsed.data.token_id, operation: operation.id, mode: parsed.data.mode, daily_limit: parsed.data.mode === 'allow' ? (parsed.data.daily_limit ?? null) : null, updated_by: gate.session.id, updated_at: new Date().toISOString() },
      { onConflict: 'token_id,operation' }
    );
    if (error) return NextResponse.json({ error: 'Could not save changes' }, { status: 500 });
  }

  await writeAudit(db as never, gate.session.id, 'update', 'agent_grant', parsed.data.token_id, {
    before: { operation: operation.id, mode: (before as { mode: string } | null)?.mode ?? 'approve' },
    after: { operation: operation.id, mode: parsed.data.mode, daily_limit: parsed.data.mode === 'allow' ? (parsed.data.daily_limit ?? null) : null },
  });
  return NextResponse.json({ ok: true });
}
