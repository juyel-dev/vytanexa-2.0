'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { MAX_BATCH, NO_FILTERS, distinct, filterItems, isBatchable, needsConfirmation, selectableIds, type Filters } from '@/lib/agent-batch';
import { operationTitle } from '@/lib/agent-labels';
import { tabHref } from '@/lib/agent-page';
import type { ActionView } from '@/lib/agent-types';
import { ActionCard, type DecideHandler } from './ActionCard';
import { agentFetch } from './api';
import { copy } from './copy';
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS_RING } from './tones';

type Confirm = { kind: 'single'; action: ActionView; note: string } | { kind: 'batch'; ids: string[] } | null;

const SELECT = `h-9 rounded-md border border-neutral-300 bg-white px-2 text-admin-small text-neutral-800 ${FOCUS_RING}`;

export function ApprovalQueue({ pending, totalPending, role }: { pending: ActionView[]; totalPending: number; role: string }) {
  const c = copy.approvals;
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<Confirm>(null);

  const items = useMemo(
    () => pending.map((a) => ({ a, id: a.id, operation: a.operation, tier: a.tier, agentName: a.agent_tokens?.name ?? null, stale: Boolean(a.review?.stale) })),
    [pending]
  );
  const visible = filterItems(items, filters);
  const eligible = (x: (typeof items)[number]) => isBatchable(x) && !(x.tier === 'critical' && role !== 'super_admin');
  const chosen = visible.filter((x) => selected.has(x.id) && eligible(x));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BATCH) next.add(id);
      return next;
    });
  }

  async function decide(action: ActionView, decision: 'approve' | 'decline', note: string) {
    setBusyId(action.id);
    const ack = Boolean(action.review?.stale);
    const res = await agentFetch<{ status?: string; result_status?: number }>(`/api/admin/agent/actions/${action.id}/decide`, 'POST', {
      decision,
      note: note || undefined,
      acknowledge_stale: decision === 'approve' && ack ? true : undefined,
    });
    setBusyId(null);
    if (!res.ok) toast.push(`${copy.common.failedPrefix}: ${res.message}`, 'error');
    else if (decision === 'approve' && res.data.status === 'failed') toast.push(c.approvedButFailed(res.data.result_status ?? '?'), 'error');
    else toast.push(decision === 'approve' ? c.approvedDone : c.declinedDone);
    router.refresh();
  }

  const onDecide: DecideHandler = (action, decision, note) => {
    const risky = decision === 'approve' && needsConfirmation({ tier: action.tier, kind: action.review?.kind, stale: Boolean(action.review?.stale) });
    if (risky) setConfirm({ kind: 'single', action, note });
    else void decide(action, decision, note);
  };

  async function approveBatch(ids: string[]) {
    setBatchBusy(true);
    let ok = 0;
    const reasons: string[] = [];
    for (const id of ids) {
      const res = await agentFetch<{ status?: string }>(`/api/admin/agent/actions/${id}/decide`, 'POST', { decision: 'approve', note: c.batchNote });
      if (res.ok && res.data.status !== 'failed') ok += 1;
      else reasons.push(res.ok ? 'the change failed' : res.message);
    }
    setBatchBusy(false);
    setConfirm(null);
    setSelected(new Set());
    const failed = ids.length - ok;
    toast.push(failed ? c.batchPartial(ok, failed, Array.from(new Set(reasons)).join('; ')) : c.batchDone(ok), failed ? 'error' : undefined);
    router.refresh();
  }

  if (pending.length === 0) {
    return (
      <div className={`${CARD} flex flex-col items-center gap-2 px-6 py-12 text-center`}>
        <CheckCircle2 className="h-10 w-10 text-life-600" aria-hidden />
        <h2 className="text-admin-h2 text-neutral-900">{c.emptyTitle}</h2>
        <p className="max-w-md text-admin-body text-neutral-600">{c.emptyBody}</p>
        <Link href={tabHref('history')} className={`mt-2 ${BTN_SECONDARY}`}>
          {c.viewHistory}
        </Link>
      </div>
    );
  }

  const confirmTitle = (a: ActionView) =>
    a.tier === 'critical' ? c.confirmCriticalTitle : a.review?.kind === 'delete' ? c.confirmDeleteTitle : c.confirmStaleTitle;
  const confirmBody = (a: ActionView) =>
    a.tier === 'critical' ? c.confirmCriticalBody : a.review?.kind === 'delete' ? c.confirmDeleteBody : c.confirmStaleBody;

  return (
    <section className="flex flex-col gap-4">
      {totalPending > pending.length && <p className="rounded-md bg-amber-50 px-3 py-2 text-admin-small text-amber-900">{c.truncated(pending.length, totalPending)}</p>}

      {pending.length > 1 && (
        <div className={`${CARD} flex flex-wrap items-center gap-2 p-3`}>
          <select aria-label={c.filterTier} value={filters.tier} onChange={(e) => setFilters({ ...filters, tier: e.target.value as Filters['tier'] })} className={SELECT}>
            <option value="all">{c.allImpacts}</option>
            <option value="standard">Standard</option>
            <option value="high">High impact</option>
            <option value="critical">Critical</option>
          </select>
          <select aria-label={c.filterAgent} value={filters.agent} onChange={(e) => setFilters({ ...filters, agent: e.target.value })} className={SELECT}>
            <option value="all">{c.allAgents}</option>
            {distinct(pending.map((a) => a.agent_tokens?.name ?? null)).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <select aria-label={c.filterAction} value={filters.operation} onChange={(e) => setFilters({ ...filters, operation: e.target.value })} className={SELECT}>
            <option value="all">{c.allActions}</option>
            {distinct(pending.map((a) => a.operation)).map((n) => (
              <option key={n} value={n}>
                {operationTitle(n)}
              </option>
            ))}
          </select>
          <span className="text-admin-small text-neutral-500">{c.showing(visible.length, pending.length)}</span>
          <span className="ml-auto flex items-center gap-2">
            <button type="button" className={BTN_SECONDARY} disabled={batchBusy} onClick={() => setSelected(new Set(selectableIds(visible)))}>
              {c.selectSafe}
            </button>
            <button type="button" className={BTN_PRIMARY} disabled={batchBusy || chosen.length === 0} onClick={() => setConfirm({ kind: 'batch', ids: chosen.map((x) => x.id) })}>
              {c.approveSelected(chosen.length)}
            </button>
          </span>
          <p className="w-full text-admin-small text-neutral-500">{c.batchHint(MAX_BATCH)}</p>
        </div>
      )}

      {visible.map(({ a }) => (
        <ActionCard
          key={a.id}
          action={a}
          role={role}
          busy={busyId === a.id || batchBusy}
          selectable={pending.length > 1}
          selected={selected.has(a.id)}
          onToggle={toggle}
          onDecide={onDecide}
        />
      ))}

      <ConfirmDialog
        open={confirm !== null}
        variant={confirm?.kind === 'single' && confirm.action.tier !== 'critical' && confirm.action.review?.kind !== 'delete' ? 'warning' : 'danger'}
        title={confirm?.kind === 'batch' ? c.batchTitle(confirm.ids.length) : confirm?.kind === 'single' ? confirmTitle(confirm.action) : ''}
        description={confirm?.kind === 'batch' ? c.batchBody : confirm?.kind === 'single' ? confirmBody(confirm.action) : ''}
        confirmLabel={c.approve}
        cancelLabel={copy.common.cancel}
        busy={batchBusy || busyId !== null}
        busyLabel={c.approving}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.kind === 'batch') void approveBatch(confirm.ids);
          else {
            const { action, note } = confirm;
            setConfirm(null);
            void decide(action, 'approve', note);
          }
        }}
      />
    </section>
  );
}
