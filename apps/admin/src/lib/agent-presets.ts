/**
 * Access presets for agent tokens (pure, unit-tested).
 * A preset expands to explicit per-operation grants. `approve` is the default
 * and is therefore never stored. Critical operations can never be `allow`.
 */
export const PRESET_IDS = ['reset', 'read_only', 'content_editor', 'moderator'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export type PresetOp = { id: string; tier: 'standard' | 'high' | 'critical' };
export type GrantSpec = { operation: string; mode: 'allow' | 'deny'; daily_limit: number | null };

export const PRESET_LABEL: Record<PresetId, string> = {
  reset: 'Everything needs approval (default)',
  read_only: 'Read-only (block everything)',
  content_editor: 'Content editor',
  moderator: 'Moderator',
};

export const PRESET_HELP: Record<PresetId, string> = {
  reset: 'Clears all custom permissions. Whatever the agent proposes waits for your approval.',
  read_only: 'The agent can look at data, but every change it proposes is blocked.',
  content_editor: 'Creating and editing articles, polls and custom pages runs automatically (up to 30 a day each). Deletes are blocked. Everything else needs approval.',
  moderator: 'Lead status changes, official Q&A answers and closing polls run automatically (up to 50 a day each). Deletes are blocked. Everything else needs approval.',
};

const CONTENT_ALLOW = ['articles.create', 'articles.update', 'polls.create', 'polls.update', 'custom_pages.create', 'custom_pages.update'];
const MODERATOR_ALLOW = ['leads.set_status', 'qa.answer', 'polls.close'];

export function presetGrants(preset: PresetId, ops: PresetOp[]): GrantSpec[] {
  const out: GrantSpec[] = [];
  for (const op of ops) {
    const isDelete = op.id.endsWith('.delete');
    if (preset === 'read_only') {
      out.push({ operation: op.id, mode: 'deny', daily_limit: null });
    } else if (preset === 'content_editor' || preset === 'moderator') {
      const allowList = preset === 'content_editor' ? CONTENT_ALLOW : MODERATOR_ALLOW;
      if (allowList.includes(op.id) && op.tier !== 'critical') {
        out.push({ operation: op.id, mode: 'allow', daily_limit: preset === 'content_editor' ? 30 : 50 });
      } else if (isDelete) {
        out.push({ operation: op.id, mode: 'deny', daily_limit: null });
      }
    }
  }
  return out;
}

/** True when an `allow` grant has used up today's allowance and must go to a human. */
export function limitReached(limit: number | null | undefined, usedToday: number): boolean {
  return limit != null && usedToday >= limit;
}

export function utcDayStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}
