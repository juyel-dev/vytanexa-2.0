import type { SupabaseClient } from '@supabase/supabase-js';
import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { OPERATIONS } from '@/lib/agent-operations';
import { loadReport } from '@/lib/agent-digest';
import { loadAgreement } from '@/lib/moderation-agreement-loader';
import { HISTORY_PAGE_SIZE, allowedTabs, parsePage, parseTab } from '@/lib/agent-page';
import { countPending, expireOverdue, loadHistory, loadPending, loadTokens } from '@/lib/agent-page-data';
import { AgentSummary } from '@/components/agent/AgentSummary';
import { AgentTabs } from '@/components/agent/AgentTabs';
import { ApprovalQueue } from '@/components/agent/ApprovalQueue';
import { HistoryList } from '@/components/agent/HistoryList';
import { ShadowInsights } from '@/components/agent/ShadowInsights';
import { AccessPanel } from '@/components/agent/access/AccessPanel';
import { copy } from '@/components/agent/copy';

export const dynamic = 'force-dynamic';

/**
 * Agent control: approve or decline what connected AI agents propose, review
 * what happened, and (super admin) manage which agents may do what.
 *
 * The page is a thin composition: tab + page come from the URL
 * (lib/agent-page.ts), data from lib/agent-page-data.ts, copy from
 * components/agent/copy.ts.
 */
export default async function AgentPage({ searchParams }: { searchParams: { tab?: string | string[]; page?: string | string[] } }) {
  const session = await requireRole('admin');
  const isSuper = session.role === 'super_admin';
  const tab = parseTab(searchParams.tab, isSuper);
  const db = createServiceRoleClient() as unknown as SupabaseClient;

  await expireOverdue(db);
  const pendingCount = await countPending(db);

  const report = tab === 'access' ? null : await loadReport(db, 7).catch(() => null);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-admin-h1 text-neutral-900">{copy.page.title}</h1>
        <p className="mt-1 text-admin-body text-neutral-600">{copy.page.subtitle}</p>
      </header>

      {report && <AgentSummary report={report} />}

      <AgentTabs active={tab} tabs={allowedTabs(isSuper)} pendingCount={pendingCount} />

      {tab === 'approvals' && <ApprovalQueue pending={await loadPending(db)} totalPending={pendingCount} role={session.role} />}

      {tab === 'history' && (
        <>
          <ShadowInsights agreement={await loadAgreement(db, 30).catch(() => [])} />
          <HistoryList {...(await loadHistory(db, parsePage(searchParams.page)))} page={parsePage(searchParams.page)} pageSize={HISTORY_PAGE_SIZE} />
        </>
      )}

      {tab === 'access' && isSuper && (
        <AccessPanel tokens={await loadTokens(db)} operations={OPERATIONS.map((o) => ({ id: o.id, summary: o.summary, tier: o.tier }))} />
      )}
    </div>
  );
}
