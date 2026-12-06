'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { StatusBadge, type StatusColor } from '@/components/ui/StatusBadge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { COPY } from './copy';

export type ClaimRow = {
  id: string;
  status: string;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  note: string | null;
  registrationGiven: string | null;
  claimantEmail: string | null;
  doctorSlug: string;
  doctorName: string;
  registrationOnFile: string | null;
  registrationNoOnFile: string | null;
  hasOwner: boolean;
};

type Action = { row: ClaimRow; kind: 'approve' | 'transfer' | 'reject' };

const STATUS_COLOR: Record<string, StatusColor> = {
  pending: 'pending',
  approved: 'approved',
  rejected: 'rejected',
  withdrawn: 'neutral',
};

function normalize(v: string | null): string {
  return (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function registrationMatches(row: ClaimRow): boolean | null {
  if (!row.registrationGiven || !row.registrationNoOnFile) return null;
  return normalize(row.registrationGiven).includes(normalize(row.registrationNoOnFile));
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function ClaimsManager({ rows, status, counts }: { rows: ClaimRow[]; status: string; counts: Record<string, number> }) {
  const router = useRouter();
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setAction(null);
    setNote('');
  };

  const submit = async () => {
    if (!action) return;
    setBusy(true);
    const res = await fetch(`/api/admin/doctor-claims/${action.row.id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        decision: action.kind === 'reject' ? 'reject' : 'approve',
        replace: action.kind === 'transfer',
        note,
      }),
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => null) : null;
      toast.push(d?.error ?? COPY.failed, 'error');
      return;
    }
    toast.push(COPY.saved, 'success');
    setAction(null);
    setNote('');
    router.refresh();
  };

  const dialog = action
    ? action.kind === 'reject'
      ? { title: COPY.rejectTitle, description: COPY.rejectBody, label: COPY.reject, variant: 'danger' as const }
      : action.kind === 'transfer'
        ? { title: COPY.transferTitle, description: COPY.transferBody, label: COPY.approveTransfer, variant: 'warning' as const }
        : { title: COPY.approveTitle, description: COPY.approveBody, label: COPY.approve, variant: 'info' as const }
    : null;

  return (
    <div className="flex flex-col gap-4">
      <nav className="flex flex-wrap gap-2" aria-label="Claim status">
        {Object.keys(COPY.tabs).map((key) => (
          <Link
            key={key}
            href={`/doctor-claims?status=${key}`}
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
          {rows.map((row) => {
            const match = registrationMatches(row);
            return (
              <li key={row.id} className="rounded-lg border border-neutral-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-admin-body font-medium text-neutral-900">{row.doctorName}</p>
                    <p className="text-[13px] text-neutral-500">
                      {COPY.claimant}: {row.claimantEmail ?? 'unknown'} · {COPY.submitted} {formatDate(row.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {row.hasOwner && row.status === 'pending' && <StatusBadge color="rejected" label={COPY.dispute} />}
                    <StatusBadge color={STATUS_COLOR[row.status] ?? 'neutral'} label={COPY.tabs[row.status] ?? row.status} />
                  </div>
                </div>

                <dl className="mt-3 grid gap-2 text-[13px] text-neutral-700 sm:grid-cols-2">
                  <div>
                    <dt className="text-neutral-500">{COPY.registrationGiven}</dt>
                    <dd>
                      {row.registrationGiven ?? '—'}
                      {match !== null && (
                        <span className={match ? ' text-life-700' : ' text-emergency-700'}>
                          {' '}
                          · {match ? COPY.registrationMatch : COPY.registrationDiffers}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-neutral-500">{COPY.registrationOnFile}</dt>
                    <dd>{row.registrationOnFile ?? '—'}</dd>
                  </div>
                  {row.note && (
                    <div className="sm:col-span-2">
                      <dt className="text-neutral-500">{COPY.note}</dt>
                      <dd className="whitespace-pre-wrap">{row.note}</dd>
                    </div>
                  )}
                  {row.decisionNote && (
                    <div className="sm:col-span-2">
                      <dt className="text-neutral-500">{COPY.decisionNote}</dt>
                      <dd className="whitespace-pre-wrap">{row.decisionNote}</dd>
                    </div>
                  )}
                </dl>

                {row.status === 'pending' && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setAction({ row, kind: row.hasOwner ? 'transfer' : 'approve' })}
                      className="min-h-[44px] rounded-lg bg-brand-600 px-4 text-admin-body text-white hover:bg-brand-700"
                    >
                      {row.hasOwner ? COPY.approveTransfer : COPY.approve}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAction({ row, kind: 'reject' })}
                      className="min-h-[44px] rounded-lg border border-neutral-300 px-4 text-admin-body text-neutral-700 hover:bg-neutral-50"
                    >
                      {COPY.reject}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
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
          onCancel={close}
        >
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={COPY.notePlaceholder}
            className="mt-3 w-full rounded-lg border border-neutral-300 p-2 text-admin-body"
          />
        </ConfirmDialog>
      )}
    </div>
  );
}
