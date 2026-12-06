import Link from 'next/link';
import { tabHref, type AgentTab } from '@/lib/agent-page';
import { copy } from './copy';
import { FOCUS_RING } from './tones';

/**
 * URL-driven tabs (plain links): deep-linkable, survive refresh and
 * router.refresh(), and need no client JavaScript. Add a tab by extending
 * TABS in lib/agent-page.ts and copy.tabs.
 */
export function AgentTabs({ active, tabs, pendingCount }: { active: AgentTab; tabs: readonly AgentTab[]; pendingCount: number }) {
  return (
    <nav aria-label={copy.tabs.label} className="flex gap-1 border-b border-admin-border">
      {tabs.map((tab) => {
        const isActive = tab === active;
        return (
          <Link
            key={tab}
            href={tabHref(tab)}
            aria-current={isActive ? 'page' : undefined}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-admin-body font-medium ${FOCUS_RING} ${
              isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-900'
            }`}
          >
            {copy.tabs[tab]}
            {tab === 'approvals' && pendingCount > 0 && (
              <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-semibold leading-none text-white" aria-label={`${pendingCount} waiting`}>
                {pendingCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
