'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { maskPhone } from '@/lib/audit-redact';
import type { SubmissionField, SubmissionFilter } from '@/lib/page-submissions';

export type InboxItem = {
  id: string;
  block_index: number;
  created_at: string;
  submitter_phone: string | null;
  handled_at: string | null;
  handled_by_name: string | null;
  fields: SubmissionField[];
};

const TABS: { key: SubmissionFilter; label: string }[] = [
  { key: 'new', label: 'নতুন' },
  { key: 'handled', label: 'নিষ্পন্ন' },
  { key: 'all', label: 'সব' },
];

/**
 * Inbox for one page's form submissions (#118). Every submitted value is rendered through
 * React as plain text (escaped) — never as HTML. The phone is hidden behind a tap; that is a
 * convenience against shoulder-surfing, not access control (the admin already has the data).
 */
export function SubmissionsInbox({
  pageId,
  pageTitle,
  items,
  filter,
  counts,
  pageNo,
  pages,
}: {
  pageId: string;
  pageTitle: string;
  items: InboxItem[];
  filter: SubmissionFilter;
  counts: Record<SubmissionFilter, number>;
  pageNo: number;
  pages: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<InboxItem | null>(null);

  const href = (f: SubmissionFilter, p = 1) => `/pages/${pageId}/submissions?filter=${f}${p > 1 ? `&page=${p}` : ''}`;

  const setHandled = async (item: InboxItem, handled: boolean) => {
    setBusyId(item.id);
    const res = await fetch(`/api/admin/page-submissions/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handled }),
    }).catch(() => null);
    setBusyId(null);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => null) : null;
      toast.push(d?.error ?? 'আপডেট করা যায়নি', 'error');
      router.refresh();
      return;
    }
    toast.push(handled ? '✅ নিষ্পন্ন হিসেবে চিহ্নিত' : 'আবার "নতুন" করা হয়েছে', 'success');
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    const res = await fetch(`/api/admin/page-submissions/${target.id}`, { method: 'DELETE' }).catch(() => null);
    setBusyId(null);
    setDeleteTarget(null);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => null) : null;
      toast.push(d?.error ?? 'মুছে ফেলা যায়নি', 'error');
      router.refresh();
      return;
    }
    toast.push('সাবমিশন মুছে ফেলা হয়েছে', 'success');
    router.refresh();
  };

  const toggleReveal = (id: string) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <div className="flex flex-col gap-4">
        <div>
          <a href="/pages" className="inline-flex min-h-[44px] items-center text-admin-small text-brand-600 hover:underline">
            ← কাস্টম পেজ
          </a>
          <h1 className="text-admin-h1 text-neutral-900">ফর্ম সাবমিশন</h1>
          <p className="mt-1 text-admin-body text-neutral-500">
            পেজ: <a href={`/pages/${pageId}`} className="font-medium text-neutral-800 hover:text-brand-600">{pageTitle}</a>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <a
              key={t.key}
              href={href(t.key)}
              className={`inline-flex min-h-[44px] items-center rounded-lg px-4 text-admin-body font-medium ${
                filter === t.key
                  ? 'bg-brand-600 text-white'
                  : 'border border-admin-border bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {t.label} ({counts[t.key]})
            </a>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border border-admin-border bg-white p-10 text-center text-admin-body text-neutral-500">
            {filter === 'new' ? '🎉 কোনো নতুন সাবমিশন নেই' : 'এই তালিকায় কোনো সাবমিশন নেই'}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((item) => {
              const isHandled = !!item.handled_at;
              const phoneShown = revealed.has(item.id);
              return (
                <div key={item.id} className="rounded-xl border border-admin-border bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-admin-small text-neutral-500">
                      {new Date(item.created_at).toLocaleString('bn-IN')} · ব্লক {item.block_index + 1}
                    </p>
                    {isHandled ? (
                      <span className="rounded-full bg-life-100 px-2 py-0.5 text-[12px] font-medium text-life-700">
                        ✅ নিষ্পন্ন
                        {item.handled_by_name ? ` · ${item.handled_by_name}` : ''}
                        {item.handled_at ? ` · ${new Date(item.handled_at).toLocaleDateString('bn-IN')}` : ''}
                      </span>
                    ) : (
                      <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[12px] font-medium text-brand-700">নতুন</span>
                    )}
                  </div>

                  <dl className="mt-3 flex flex-col gap-2">
                    {item.fields.map((f) => (
                      <div key={f.key}>
                        <dt className="text-admin-small text-neutral-500">{f.label}</dt>
                        <dd className="whitespace-pre-wrap break-words text-admin-body text-neutral-900">{f.value}</dd>
                      </div>
                    ))}
                    {item.submitter_phone && (
                      <div>
                        <dt className="text-admin-small text-neutral-500">ফোন</dt>
                        <dd className="flex items-center gap-2 text-admin-body text-neutral-900">
                          <span>{phoneShown ? item.submitter_phone : maskPhone(item.submitter_phone)}</span>
                          <button
                            onClick={() => toggleReveal(item.id)}
                            className="min-h-[44px] rounded-md px-3 text-admin-small text-brand-600 hover:bg-neutral-50"
                          >
                            {phoneShown ? 'লুকান' : 'দেখুন'}
                          </button>
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => setHandled(item, !isHandled)}
                      disabled={busyId === item.id}
                      className="min-h-[44px] rounded-md border border-admin-border bg-white px-4 text-admin-small font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
                    >
                      {isHandled ? '↩️ আবার নতুন করুন' : '✅ নিষ্পন্ন করুন'}
                    </button>
                    <button
                      onClick={() => setDeleteTarget(item)}
                      disabled={busyId === item.id}
                      className="min-h-[44px] rounded-md border border-admin-border bg-white px-4 text-admin-small font-semibold text-emergency-600 hover:bg-emergency-50 disabled:opacity-50"
                    >
                      🗑️ মুছুন (স্প্যাম)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {pages > 1 && (
          <nav className="flex items-center justify-between gap-2" aria-label="পৃষ্ঠা">
            {pageNo > 1 ? (
              <a href={href(filter, pageNo - 1)} className="inline-flex min-h-[44px] items-center rounded-lg border border-admin-border bg-white px-4 text-admin-body text-neutral-700 hover:bg-neutral-50">
                ← আগের
              </a>
            ) : (
              <span />
            )}
            <span className="text-admin-body text-neutral-600">
              পৃষ্ঠা {pageNo} / {pages}
            </span>
            {pageNo < pages ? (
              <a href={href(filter, pageNo + 1)} className="inline-flex min-h-[44px] items-center rounded-lg border border-admin-border bg-white px-4 text-admin-body text-neutral-700 hover:bg-neutral-50">
                পরের →
              </a>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="সাবমিশন মুছে ফেলবেন?"
        description="এটি স্থায়ীভাবে মুছে যাবে (শুধু স্প্যামের জন্য)। অডিট লগে একটি মাস্ক করা রেকর্ড থাকবে।"
        confirmLabel="মুছে ফেলুন"
        variant="danger"
        busy={busyId !== null && busyId === deleteTarget?.id}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
