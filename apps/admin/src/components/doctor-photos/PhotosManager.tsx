'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { COPY } from './copy';

export type PhotoRow = {
  id: string;
  status: string;
  createdAt: string;
  doctorName: string;
  uploaderEmail: string | null;
  newUrl: string | null;
  currentUrl: string | null;
  note: string | null;
};

type Action = { row: PhotoRow; kind: 'approve' | 'reject' };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

const STATUS_LABEL: Record<string, string> = { approved: COPY.statusApproved, rejected: COPY.statusRejected, replaced: COPY.statusReplaced };

export function PhotosManager({ rows, status, counts }: { rows: PhotoRow[]; status: string; counts: Record<string, number> }) {
  const router = useRouter();
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!action) return;
    setBusy(true);
    const res = await fetch(`/api/admin/doctor-photos/${action.row.id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: action.kind, note: action.kind === 'reject' ? note : '' }),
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
    ? action.kind === 'approve'
      ? { title: COPY.approveTitle, description: COPY.approveBody, label: COPY.approve, variant: 'info' as const }
      : { title: COPY.rejectTitle, description: COPY.rejectBody, label: COPY.reject, variant: 'danger' as const }
    : null;

  return (
    <div className="flex flex-col gap-4">
      <nav className="flex flex-wrap gap-2" aria-label="Photo status">
        {Object.keys(COPY.tabs).map((key) => (
          <Link
            key={key}
            href={`/doctor-photos?status=${key}`}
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
                    {COPY.submittedBy}: {row.uploaderEmail ?? 'unknown'} · {COPY.when} {formatDate(row.createdAt)}
                  </p>
                </div>
                {row.status !== 'pending' && <StatusBadge color={row.status === 'approved' ? 'approved' : 'neutral'} label={STATUS_LABEL[row.status] ?? row.status} />}
              </div>

              <div className="mt-3 flex flex-wrap gap-4">
                <figure className="flex flex-col gap-1">
                  {row.newUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.newUrl} alt={row.doctorName} className="h-40 w-40 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-neutral-100 text-[13px] text-neutral-500">—</div>
                  )}
                </figure>
                <figure className="flex flex-col gap-1">
                  {row.currentUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.currentUrl} alt="" className="h-40 w-40 rounded-lg object-cover opacity-80" />
                  ) : (
                    <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-neutral-100 text-[13px] text-neutral-500">{COPY.none}</div>
                  )}
                  <figcaption className="text-[12px] text-neutral-500">{COPY.current}</figcaption>
                </figure>
              </div>

              {row.note && <p className="mt-2 text-[13px] text-neutral-600">{row.note}</p>}

              {row.status === 'pending' && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAction({ row, kind: 'approve' })}
                    className="min-h-[44px] rounded-lg bg-brand-600 px-4 text-admin-body text-white hover:bg-brand-700"
                  >
                    {COPY.approve}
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
          onCancel={() => {
            if (busy) return;
            setAction(null);
            setNote('');
          }}
        >
          {action?.kind === 'reject' && (
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={COPY.notePlaceholder}
              className="mt-3 w-full rounded-lg border border-neutral-300 p-2 text-admin-body"
            />
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
