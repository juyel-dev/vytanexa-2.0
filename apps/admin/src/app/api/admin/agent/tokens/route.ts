import 'server-only';
import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { hashAgentToken } from '@/lib/agent-auth';
import { renamedTokenName } from '@/lib/token-name';
import { isSameOrigin } from '@/lib/same-origin';

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(['read', 'moderate', 'propose'])).min(1),
  daily_action_cap: z.number().int().min(1).max(5000).default(200),
  expires_in_days: z.number().int().min(1).max(365).default(90),
});
const renameSchema = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80) });
const revokeSchema = z.object({ id: z.string().uuid() });

/** POST — create a token (super_admin). The raw token is returned ONCE; only its sha256 is stored. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  const gate = await requireRoleApi('super_admin');
  if ('error' in gate) return gate.error;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

  const raw = `vtx_agent_${randomBytes(32).toString('hex')}`;
  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const { data, error } = await db
    .from('agent_tokens')
    .insert({
      name: parsed.data.name,
      token_hash: hashAgentToken(raw),
      scopes: [...new Set(parsed.data.scopes)],
      daily_action_cap: parsed.data.daily_action_cap,
      created_by: gate.session.id,
      expires_at: new Date(Date.now() + parsed.data.expires_in_days * 86_400_000).toISOString(),
    })
    .select('id')
    .single();
  if (error || !data) return NextResponse.json({ error: 'Could not create the token' }, { status: 500 });

  await writeAudit(db as never, gate.session.id, 'create', 'agent_token', (data as { id: string }).id, {
    after: { name: parsed.data.name, scopes: parsed.data.scopes, cap: parsed.data.daily_action_cap },
  });
  return NextResponse.json({ ok: true, id: (data as { id: string }).id, token: raw });
}

/** PATCH — revoke a token (super_admin). */
export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  const gate = await requireRoleApi('super_admin');
  if ('error' in gate) return gate.error;
  const parsed = revokeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const { data } = await db
    .from('agent_tokens')
    .update({ is_active: false, revoked_at: new Date().toISOString() })
    .eq('id', parsed.data.id).is('revoked_at', null)
    .select('id, name').maybeSingle();
  if (!data) return NextResponse.json({ error: 'Token not found' }, { status: 404 });

  // Pending proposals from a revoked token must not stay approvable.
  await db.from('agent_actions').update({ status: 'cancelled' }).eq('token_id', parsed.data.id).eq('status', 'pending');
  await writeAudit(db as never, gate.session.id, 'update', 'agent_token', parsed.data.id, { after: { revoked: true } });
  return NextResponse.json({ ok: true });
}

/** PUT — relabel a connection (super_admin). OAuth connections keep their "OAuth:" prefix so the kind stays visible. */
export async function PUT(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  const gate = await requireRoleApi('super_admin');
  if ('error' in gate) return gate.error;
  const parsed = renameSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

  const db = createServiceRoleClient() as unknown as SupabaseClient;
  const { data: cur } = await db.from('agent_tokens').select('id, name').eq('id', parsed.data.id).maybeSingle();
  if (!cur) return NextResponse.json({ error: 'Token not found' }, { status: 404 });
  const name = renamedTokenName((cur as { name: string }).name, parsed.data.name);
  const { error } = await db.from('agent_tokens').update({ name }).eq('id', parsed.data.id);
  if (error) return NextResponse.json({ error: 'Could not rename' }, { status: 500 });
  await writeAudit(db as never, gate.session.id, 'update', 'agent_token', parsed.data.id, { before: { name: (cur as { name: string }).name }, after: { name } });
  return NextResponse.json({ ok: true, name });
}
