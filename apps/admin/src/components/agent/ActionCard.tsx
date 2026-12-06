'use client';

import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { operationTitle } from '@/lib/agent-labels';
import type { ActionView } from '@/lib/agent-types';
import { RelativeTime } from './RelativeTime';
import { ReviewPanel } from './ReviewPanel';
import { TierBadge } from './TierBadge';
import { copy } from './copy';
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BTN_WARNING, CARD, FOCUS_RING, INPUT, TIER_ACCENT } from './tones';

export type DecideHandler = (action: ActionView, decision: 'approve' | 'decline', note: string) => void;

/** Raw request details, collapsed by default — for the curious and for debugging. */
export function TechnicalDetails({ action: a }: { action: ActionView }) {
  const c = copy.approvals;
  return (
    <details className="group text-admin-small">
      <summary className={`cursor-pointer select-none text-brand-700 hover:underline ${FOCUS_RING} rounded`}>{c.technical}</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-neutral-600">
        <dt className="text-neutral-500">{c.technicalOperation}</dt>
        <dd className="font-mono text-neutral-800">{a.operation}</dd>
        <dt className="text-neutral-500">{c.technicalRequest}</dt>
        <dd className="break-all font-mono text-neutral-800">{a.path}</dd>
      </dl>
      <p className="mt-2 text-neutral-500">{c.technicalBody}</p>
      <pre className="mt-1 max-h-72 overflow-auto rounded-md bg-neutral-50 p-3 text-neutral-800">{JSON.stringify(a.body ?? {}, null, 2)}</pre>
    </details>
  );
}

export function ActionCard({
  action: a,
  role,
  busy,
  selectable,
  selected,
  onToggle,
  onDecide,
}: {
  action: ActionView;
  role: string;
  busy: boolean;
  selectable: boolean;
  selected: boolean;
  onToggle: (id: string) => void;
  onDecide: DecideHandler;
}) {
  const c = copy.approvals;
  const [note, setNote] = useState('');
  const stale = Boolean(a.review?.stale);
  const isDelete = a.review?.kind === 'delete';
  const needsSuper = a.tier === 'critical' && role !== 'super_admin';
  const canSelect = a.tier !== 'critical' && !stale && !needsSuper && !busy;
  const approveClass = isDelete || a.tier === 'critical' ? BTN_DANGER : stale ? BTN_WARNING : BTN_PRIMARY;
  const approveLabel = stale ? c.approveAnyway : isDelete ? c.approveDelete : c.approve;

  return (
    <article className={`${CARD} ${TIER_ACCENT[a.tier]} p-4`}>
      <header className="flex flex-wrap items-start gap-3">
        {selectable && (
          <input
            type="checkbox"
            aria-label={c.selectOne}
            checked={selected}
            disabled={!canSelect}
            onChange={() => onToggle(a.id)}
            className={`mt-1 h-4 w-4 rounded border-neutral-300 ${FOCUS_RING}`}
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-admin-h3 text-neutral-900">{operationTitle(a.operation)}</h3>
            <TierBadge tier={a.tier} />
          </div>
          <p className="mt-0.5 text-admin-small text-neutral-500">
            {c.proposedBy} <b className="font-medium text-neutral-700">{a.agent_tokens?.name ?? copy.common.unknownAgent}</b> · <RelativeTime iso={a.created_at} /> · {c.expires}{' '}
            <RelativeTime iso={a.expires_at} mode="until" />
          </p>
        </div>
      </header>

      {a.tier === 'critical' && (
        <div className="mt-3 flex gap-2 rounded-md border border-emergency-200 bg-emergency-50 p-2.5 text-admin-small text-emergency-700">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{c.criticalBanner}</span>
        </div>
      )}

      {a.summary && (
        <figure className="mt-3 rounded-md bg-neutral-50 px-3 py-2">
          <figcaption className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">{c.reason}</figcaption>
          <blockquote className="mt-0.5 text-admin-body text-neutral-800">{a.summary}</blockquote>
        </figure>
      )}

      {a.review && (
        <div className="mt-3">
          <ReviewPanel review={a.review} />
        </div>
      )}

      <div className="mt-3">
        <TechnicalDetails action={a} />
      </div>

      <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3">
        <label className="sr-only" htmlFor={`note-${a.id}`}>
          {c.noteLabel}
        </label>
        <input
          id={`note-${a.id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder={c.notePlaceholder}
          className={`${INPUT} min-w-[12rem] flex-1`}
        />
        <button type="button" className={approveClass} disabled={busy || needsSuper} onClick={() => onDecide(a, 'approve', note)}>
          {approveLabel}
        </button>
        <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => onDecide(a, 'decline', note)}>
          {c.decline}
        </button>
        {needsSuper && <p className="w-full text-admin-small text-emergency-700">{c.superOnly}</p>}
      </footer>
    </article>
  );
}
