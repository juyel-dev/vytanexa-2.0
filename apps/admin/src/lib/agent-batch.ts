/**
 * Pure helpers for the approvals list: filtering and what may be batch-approved.
 * The server still enforces everything per action (role, token validity,
 * stale target); this only decides what the UI offers.
 */
export const MAX_BATCH = 25;

export type BatchItem = {
  id: string;
  operation: string;
  tier: 'standard' | 'high' | 'critical';
  agentName: string | null;
  stale: boolean;
};

export type Filters = { tier: 'all' | BatchItem['tier']; agent: string; operation: string };
export const NO_FILTERS: Filters = { tier: 'all', agent: 'all', operation: 'all' };

export function filterItems<T extends BatchItem>(items: T[], f: Filters): T[] {
  return items.filter(
    (a) =>
      (f.tier === 'all' || a.tier === f.tier) &&
      (f.agent === 'all' || (a.agentName ?? '—') === f.agent) &&
      (f.operation === 'all' || a.operation === f.operation)
  );
}

/** Critical actions and ones whose target changed always need an individual look. */
export function isBatchable(a: Pick<BatchItem, 'tier' | 'stale'>): boolean {
  return a.tier !== 'critical' && !a.stale;
}

export function selectableIds<T extends BatchItem>(items: T[]): string[] {
  return items.filter(isBatchable).slice(0, MAX_BATCH).map((a) => a.id);
}

export function distinct(values: (string | null)[]): string[] {
  return Array.from(new Set(values.map((v) => v ?? '—'))).sort();
}

/**
 * Approving these needs an explicit confirmation step: critical changes,
 * deletes, and anything whose target changed since it was proposed.
 */
export function needsConfirmation(a: { tier: BatchItem['tier']; kind?: 'create' | 'update' | 'delete' | 'other'; stale: boolean }): boolean {
  return a.tier === 'critical' || a.kind === 'delete' || a.stale;
}
