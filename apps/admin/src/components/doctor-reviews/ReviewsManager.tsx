'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { ChangeLine } from '@/lib/doctor-reviews';
import { COPY } from './copy';

export type ReviewRow = {
  id: number;
  createdAt: string;
  reviewedAt: string | null;
  doctorName: string;
  doctorSlug: string;
  actorEmail: string | null;
  lines: ChangeLine[];
  badgeRemoved: boolean;
  badgeStillRemoved: boolean;
};

type Action = { row: ReviewRow; kind: 'approve' | 'restore' | 'revert' };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function ReviewsManager({ rows, status, counts }: { rows: ReviewRow[]; status: string; counts: Record<string, number> }) {
  const router = useRouter();
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!action) return;
    setBusy(true);
    const res = await fetch(`/api/admin/doctor-reviews/${action.row.id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: action.kind === 'revert' ? 'revert' : 'approve', restoreBadge: action.kind === 'restore' }),
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => null) : null;
      toast.push(d?.error ?? COPY.failed, 'error');
      return;
    }
    toast.push(COPY.saved, 'success');
    setAction(null);
    router.refresh();
  };

  const dialog = action
    ? action.kind === 'revert'
      ? { title: COPY.revertTitle, description: COPY.revertBody, label: COPY.revert, variant: 'danger' as const }
      : action.kind === 'restore'
        ? { title: COPY.restoreTitle, description: COPY.restoreBody, label: COPY.approveRestore, variant: 'warning' as const }
        : { title: COPY.approveTitle, description: COPY.approveBody, label: COPY.approve, variant: 'info' as const }
    : null;

  return (
    <div className="flex flex-col gap-4">
      <nav className="flex flex-wrap gap-2" aria-label="Review status">
        {Object.keys(COPY.tabs).map((key) => (
          <Link
            key={key}
            href={`/doctor-reviews?status=${key}`}
            className={`min-h-[44px] rounded-full px-4 py-2.5 text-admin-body ${
              key === status ? 'bg-brand-600 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            {COPY.tabs[key]} ({counts[key] ?? 0})
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-admin-body text-neutral-500">{COPY.empty}</div>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-admin-body font-medium text-neutral-900">{row.doctorName}</p>
                  <p className="text-[13px] text-neutral-500">
                    {COPY.by}: {row.actorEmail ?? 'unknown'} · {COPY.when} {formatDate(row.createdAt)}
                    {row.reviewedAt ? ` · ${COPY.reviewedAt} ${formatDate(row.reviewedAt)}` : ''}
                  </p>
                </div>
                {row.badgeRemoved && row.badgeStillRemoved && <StatusBadge color="rejected" label={COPY.badgeRemoved} />}
              </div>

              <dl className="mt-3 flex flex-col gap-3 text-[13px] text-neutral-700">
                {row.lines.map((l) => (
                  <div key={l.key} className="grid gap-1 sm:grid-cols-[160px_1fr_1fr]">
                    <dt className="font-medium text-neutral-900">{l.label}</dt>
                    <dd>
                      <span className="text-neutral-500">{COPY.before}: </span>
                      {l.before}
                    </dd>
                    <dd>
                      <span className="text-neutral-500">{COPY.after}: </span>
                      {l.after}
                    </dd>
                  </div>
                ))}
              </dl>

              {!row.reviewedAt && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {row.badgeRemoved && row.badgeStillRemoved ? (
                    <button
                      type="button"
                      onClick={() => setAction({ row, kind: 'restore' })}
                      className="min-h-[44px] rounded-lg bg-brand-600 px-4 text-admin-body text-white hover:bg-brand-700"
                    >
                      {COPY.approveRestore}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setAction({ row, kind: 'approve' })}
                    className={`min-h-[44px] rounded-lg px-4 text-admin-body ${
                      row.badgeRemoved && row.badgeStillRemoved
                        ? 'border border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                        : 'bg-brand-600 text-white hover:bg-brand-700'
                    }`}
                  >
                    {COPY.approve}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAction({ row, kind: 'revert' })}
                    className="min-h-[44px] rounded-lg border border-neutral-300 px-4 text-admin-body text-emergency-700 hover:bg-neutral-50"
                  >
                    {COPY.revert}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {dialog && (
        <ConfirmDialog
          open
          title={dialog.title}
          description={dialog.description}
          confirmLabel={dialog.label}
          cancelLabel={COPY.cancel}
          variant={dialog.variant}
          busy={busy}
          onConfirm={submit}
          onCancel={() => !busy && setAction(null)}
        />
      )}
    </div>
  );
}
