import Link from 'next/link';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { operationTitle, statusMeta, STATUS_META } from '@/lib/agent-labels';
import { tabHref } from '@/lib/agent-page';
import type { ActionView } from '@/lib/agent-types';
import { RelativeTime } from './RelativeTime';
import { TierBadge } from './TierBadge';
import { copy } from './copy';
import { BTN_SECONDARY, CARD, FOCUS_RING, TONE_TO_BADGE } from './tones';

function HistoryRow({ a }: { a: ActionView }) {
  const c = copy.history;
  const meta = statusMeta(a.status);
  return (
    <li>
      <details className="group">
        <summary className={`flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-neutral-50 ${FOCUS_RING}`}>
          <StatusBadge label={meta.label} color={TONE_TO_BADGE[meta.tone]} />
          <span className="text-admin-body font-medium text-neutral-900">{operationTitle(a.operation)}</span>
          <TierBadge tier={a.tier} />
          {a.mode === 'allow' && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[12px] text-neutral-600 ring-1 ring-neutral-200">{copy.approvals.autoRun}</span>}
          <span className="ml-auto text-admin-small text-neutral-500">
            {a.agent_tokens?.name ?? copy.common.unknownAgent} · <RelativeTime iso={a.created_at} />
          </span>
        </summary>
        <div className="flex flex-col gap-3 border-t border-neutral-100 bg-neutral-50/60 px-4 py-3 text-admin-small text-neutral-700">
          {a.summary && (
            <p>
              <span className="text-neutral-500">{copy.approvals.reason}: </span>
              {a.summary}
            </p>
          )}
          <p>
            <span className="text-neutral-500">{c.outcome}: </span>
            {meta.hint}
            {a.result_status != null && <span className="text-neutral-500"> (HTTP {a.result_status})</span>}
          </p>
          {a.decision_note && (
            <p>
              <span className="text-neutral-500">{c.note}: </span>
              {a.decision_note}
            </p>
          )}
          {a.status === 'failed' && a.result != null && (
            <div>
              <p className="text-neutral-500">{c.error}</p>
              <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-emergency-50 p-2 text-emergency-700">{JSON.stringify(a.result, null, 2)}</pre>
            </div>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-neutral-500">{copy.approvals.technicalOperation}</dt>
            <dd className="font-mono text-neutral-800">{a.operation}</dd>
            <dt className="text-neutral-500">{copy.approvals.technicalRequest}</dt>
            <dd className="break-all font-mono text-neutral-800">{a.path}</dd>
          </dl>
          <pre className="max-h-60 overflow-auto rounded-md bg-white p-3 ring-1 ring-neutral-200">{JSON.stringify(a.body ?? {}, null, 2)}</pre>
        </div>
      </details>
    </li>
  );
}

export function HistoryList({ rows, page, pageSize, total }: { rows: ActionView[]; page: number; pageSize: number; total: number }) {
  const c = copy.history;
  if (total === 0) {
    return (
      <div className={`${CARD} px-6 py-10 text-center`}>
        <h2 className="text-admin-h2 text-neutral-900">{c.emptyTitle}</h2>
        <p className="mt-1 text-admin-body text-neutral-600">{c.emptyBody}</p>
      </div>
    );
  }
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, from + rows.length - 1);
  return (
    <section className="flex flex-col gap-3">
      <details className="text-admin-small text-neutral-600">
        <summary className={`w-fit cursor-pointer text-brand-700 hover:underline ${FOCUS_RING} rounded`}>{c.statusGuide}</summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {Object.entries(STATUS_META)
            .filter(([k]) => k !== 'pending')
            .map(([k, m]) => (
              <li key={k}>
                <b className="text-neutral-800">{m.label}</b> — {m.hint}
              </li>
            ))}
        </ul>
      </details>

      <ul className={`${CARD} divide-y divide-neutral-100 overflow-hidden`}>
        {rows.map((a) => (
          <HistoryRow key={a.id} a={a} />
        ))}
      </ul>

      <div className="flex items-center justify-between text-admin-small text-neutral-500">
        <span>{c.paged(from, to, total)}</span>
        <span className="flex gap-2">
          {page > 1 && (
            <Link href={tabHref('history', page - 1)} className={BTN_SECONDARY}>
              {c.newer}
            </Link>
          )}
          {to < total && (
            <Link href={tabHref('history', page + 1)} className={BTN_SECONDARY}>
              {c.older}
            </Link>
          )}
        </span>
      </div>
    </section>
  );
}
