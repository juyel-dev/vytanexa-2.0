/**
 * Pure URL-state helpers for the /agent page: which tab and which history page.
 * Keeping this out of the page component makes the rules testable and gives
 * new tabs one obvious place to be registered.
 */
export const TABS = ['approvals', 'history', 'access'] as const;
export type AgentTab = (typeof TABS)[number];

export const HISTORY_PAGE_SIZE = 20;

/** Tabs a role may open. Token and permission management is super-admin only. */
export function allowedTabs(isSuperAdmin: boolean): readonly AgentTab[] {
  return isSuperAdmin ? TABS : TABS.filter((t) => t !== 'access');
}

export function parseTab(value: string | string[] | undefined, isSuperAdmin: boolean): AgentTab {
  const v = Array.isArray(value) ? value[0] : value;
  const allowed = allowedTabs(isSuperAdmin);
  return allowed.find((t) => t === v) ?? 'approvals';
}

export function parsePage(value: string | string[] | undefined): number {
  const v = Array.isArray(value) ? value[0] : value;
  const n = Number.parseInt(v ?? '', 10);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}

export function tabHref(tab: AgentTab, page?: number): string {
  const q = new URLSearchParams();
  if (tab !== 'approvals') q.set('tab', tab);
  if (tab === 'history' && page && page > 1) q.set('page', String(page));
  const s = q.toString();
  return s ? `/agent?${s}` : '/agent';
}
