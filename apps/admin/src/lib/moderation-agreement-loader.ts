/**
 * Loads shadow-mode suggestions and the humans' final decisions, then scores
 * them. Items the agent itself moderated (via /api/agent/decide) are excluded
 * so agreement only measures HUMAN decisions.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { scoreAgreement, type Agreement, type EntityType, type Sample, type SuggestedAction } from '@/lib/moderation-agreement';

const TABLE: Record<EntityType, string> = { reviews: 'reviews', questions: 'questions', answers: 'answers', reports: 'data_reports' };
const BULK_ENTITY = ['review_bulk', 'question_bulk', 'answer_bulk', 'data_report_bulk'];
const CHUNK = 200;
const MAX_SUGGESTIONS = 2000;

type Suggestion = { entity_type: EntityType; entity_id: string; suggested_action: SuggestedAction };

export async function loadAgreement(db: SupabaseClient, days = 30, now = new Date()): Promise<Agreement[]> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const { data } = await db
    .from('agent_suggestions')
    .select('entity_type, entity_id, suggested_action')
    .gte('created_at', since)
    .limit(MAX_SUGGESTIONS);
  const suggestions = (data ?? []) as Suggestion[];
  if (suggestions.length === 0) return scoreAgreement([]);

  // Items an agent moderated itself.
  const { data: audits } = await db
    .from('audit_logs')
    .select('after')
    .eq('actor_type', 'agent')
    .in('entity_type', BULK_ENTITY)
    .gte('created_at', since)
    .limit(2000);
  const agentModerated = new Set<string>();
  for (const row of (audits ?? []) as { after: { ids?: string[] } | null }[]) {
    for (const id of row.after?.ids ?? []) agentModerated.add(id);
  }

  const finalStatus = new Map<string, string>();
  for (const type of Object.keys(TABLE) as EntityType[]) {
    const ids = suggestions.filter((s) => s.entity_type === type).map((s) => s.entity_id);
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { data: rows } = await db.from(TABLE[type]).select('id, status').in('id', ids.slice(i, i + CHUNK));
      for (const r of (rows ?? []) as { id: string; status: string }[]) finalStatus.set(r.id, r.status);
    }
  }

  const samples: Sample[] = suggestions.map((s) => ({
    type: s.entity_type,
    action: s.suggested_action,
    finalStatus: finalStatus.get(s.entity_id) ?? null,
    humanDecided: finalStatus.has(s.entity_id) && !agentModerated.has(s.entity_id),
  }));
  return scoreAgreement(samples);
}
