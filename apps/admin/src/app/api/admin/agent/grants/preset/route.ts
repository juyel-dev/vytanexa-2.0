import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { OPERATIONS } from '@/lib/agent-operations';
import { PRESET_IDS, presetGrants } from '@/lib/agent-presets';
import { isSameOrigin } from '@/lib/same-origin';

const schema = z.object({
  token_id: z.string().uuid(),
  preset: z.enum(PRESET_IDS),
});

/**
 * POST — replace ALL of a token's grants with a preset (super_admin).
 * Critical operations can never become `allow`; that is enforced inside
 * presetGrants and re-checked here.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  const gate = await requireRoleApi('super_admin');
  if ('error' in gate) return gate.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const { data: token } = await db.from('agent_tokens').select('id').eq('id', parsed.data.token_id).maybeSingle();
  if (!token) return NextResponse.json({ error: 'Token not found' }, { status: 404 });

  const tiers = new Map(OPERATIONS.map((o) => [o.id, o.tier]));
  const specs = presetGrants(parsed.data.preset, OPERATIONS.map((o) => ({ id: o.id, tier: o.tier })))
    .filter((g) => !(g.mode === 'allow' && tiers.get(g.operation) === 'critical'));

  const { error: delError } = await db.from('agent_grants').delete().eq('token_id', parsed.data.token_id);
  if (delError) return NextResponse.json({ error: 'Could not save changes' }, { status: 500 });
  if (specs.length > 0) {
    const now = new Date().toISOString();
    const { error } = await db.from('agent_grants').insert(
      specs.map((g) => ({ token_id: parsed.data.token_id, operation: g.operation, mode: g.mode, daily_limit: g.daily_limit, updated_by: gate.session.id, updated_at: now }))
    );
    if (error) return NextResponse.json({ error: 'Could not save changes' }, { status: 500 });
  }

  await writeAudit(db as never, gate.session.id, 'update', 'agent_grant', parsed.data.token_id, {
    after: { preset: parsed.data.preset, grants: specs.length },
  });
  return NextResponse.json({ ok: true, grants: specs.length });
}
