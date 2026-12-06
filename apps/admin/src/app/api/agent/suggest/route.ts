import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeAgentQuota, requireAgent } from '@/lib/agent-auth';
import { ALLOWED_ACTIONS, PENDING_STATUS, type EntityType } from '@/lib/moderation-agreement';

const TABLE: Record<EntityType, { table: string; softDelete: boolean }> = {
  reviews: { table: 'reviews', softDelete: true },
  questions: { table: 'questions', softDelete: true },
  answers: { table: 'answers', softDelete: true },
  reports: { table: 'data_reports', softDelete: false },
};

const schema = z.object({
  type: z.enum(['reviews', 'questions', 'answers', 'reports']),
  suggestions: z
    .array(
      z.object({
        id: z.string().uuid(),
        action: z.enum(['approve', 'reject', 'resolve', 'dismiss']),
        reason: z.string().trim().min(5).max(300),
        confidence: z.number().int().min(0).max(100).optional(),
      })
    )
    .min(1)
    .max(50),
});

/**
 * POST /api/agent/suggest — SHADOW MODE. Scope: moderate.
 * Records what the agent would decide for pending items WITHOUT changing them.
 * Humans moderate as usual; /agent compares the two to measure whether the
 * agent is reliable enough for autopilot. Only pending/open items are
 * recorded; the latest suggestion per item wins. Counts against the daily cap.
 */
export async function POST(request: Request) {
  const auth = await requireAgent(request, 'moderate');
  if ('error' in auth) return auth.error;
  const { agent } = auth;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  const { type } = parsed.data;

  const bad = parsed.data.suggestions.filter((s) => !ALLOWED_ACTIONS[type].includes(s.action));
  if (bad.length) return NextResponse.json({ error: 'action_not_allowed_for_type', allowed: ALLOWED_ACTIONS[type] }, { status: 400 });

  // One suggestion per item (last one in the request wins).
  const byId = new Map(parsed.data.suggestions.map((s) => [s.id, s]));
  const ids = Array.from(byId.keys());

  const src = TABLE[type];
  const base = agent.db.from(src.table).select('id, status').in('id', ids);
  const { data, error } = src.softDelete ? await base.is('deleted_at', null) : await base;
  if (error) return NextResponse.json({ error: 'query_failed' }, { status: 500 });

  const rows = (data ?? []) as unknown as { id: string; status: string }[];
  const status = new Map(rows.map((r) => [r.id, r.status]));
  const eligible = ids.filter((id) => status.get(id) === PENDING_STATUS[type]);
  const skipped = ids
    .filter((id) => !eligible.includes(id))
    .map((id) => ({ id, reason: status.has(id) ? 'already_moderated' : 'not_found' }));

  if (eligible.length === 0) return NextResponse.json({ ok: true, recorded: 0, skipped });
  if (!(await consumeAgentQuota(agent, eligible.length))) return NextResponse.json({ error: 'daily_cap_reached' }, { status: 429 });

  const now = new Date().toISOString();
  const { error: upsertError } = await agent.db.from('agent_suggestions').upsert(
    eligible.map((id) => {
      const s = byId.get(id)!;
      return {
        token_id: agent.tokenId,
        entity_type: type,
        entity_id: id,
        suggested_action: s.action,
        reason: s.reason,
        confidence: s.confidence ?? null,
        created_at: now,
      };
    }) as never,
    { onConflict: 'token_id,entity_type,entity_id' }
  );
  if (upsertError) return NextResponse.json({ error: 'save_failed' }, { status: 500 });

  return NextResponse.json({ ok: true, recorded: eligible.length, skipped });
}
