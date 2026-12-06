'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ModerationShell } from '@/components/moderation/ModerationShell';
import {
  describeBulkOutcome,
  matchesAnswerSearch,
  type AnswerAction,
  type AnswerTab,
} from '@/lib/answers-moderation';

export type QueueAnswer = {
  id: string;
  body: string;
  author_name: string | null;
  status: string;
  created_at: string;
  /** Parent question title; null when the question is gone. */
  question_title: string | null;
};

type BulkResult = { ok: true; updated: number; skipped: number } | { ok: false; error: string };

async function callBulk(ids: string[], action: AnswerAction, reason?: string): Promise<BulkResult> {
  const res = await fetch('/api/admin/answers/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, action, reason }),
  }).catch(() => null);
  if (!res) return { ok: false, error: 'নেটওয়ার্ক সমস্যা — আবার চেষ্টা করুন' };
  const data = (await res.json().catch(() => null)) as
    | { updated?: number; skipped?: number; error?: string }
    | null;
  if (!res.ok) return { ok: false, error: data?.error ?? 'বাল্ক অ্যাকশন করা যায়নি' };
  return { ok: true, updated: data?.updated ?? ids.length, skipped: data?.skipped ?? 0 };
}

/**
 * Community-answers moderation queue (#129) — A03 unified pattern, answers
 * variant. Per-item buttons call the same bulk endpoint with one id, so there
 * is a single guarded write path (pending-only, audited as `answer_bulk`).
 * Answer text is rendered as plain text (React escapes it) — never as HTML.
 */
export function AnswersQueue({
  answers,
  tab,
  counts,
}: {
  answers: QueueAnswer[];
  tab: AnswerTab;
  counts: { pending: number; approved: number; rejected: number };
}) {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelected(new Set());
  }, [answers]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<QueueAnswer | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [bulkConfirm, setBulkConfirm] = useState<AnswerAction | null>(null);

  const filtered = useMemo(
    () =>
      answers.filter((a) =>
        matchesAnswerSearch(
          { body: a.body, question_title: a.question_title ?? '', author_name: a.author_name },
          search
        )
      ),
    [answers, search]
  );

  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const dropFromSelection = (id: string) =>
    setSelected((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  const runSingle = async (a: QueueAnswer, action: AnswerAction, reason?: string) => {
    setBusyId(a.id);
    const result = await callBulk([a.id], action, reason);
    setBusyId(null);
    if (!result.ok) {
      toast.push(result.error, 'error');
      router.refresh(); // someone else may already have moderated it
      return;
    }
    dropFromSelection(a.id);
    toast.push(describeBulkOutcome(action, result), 'success');
    router.refresh();
  };

  const confirmReject = async () => {
    if (!rejectTarget) return;
    const target = rejectTarget;
    const reason = rejectReason.trim() || undefined;
    setRejectTarget(null);
    setRejectReason('');
    await runSingle(target, 'reject', reason);
  };

  const runBulk = async (action: AnswerAction) => {
    setBulkBusy(true);
    const result = await callBulk([...selected], action);
    setBulkBusy(false);
    setBulkConfirm(null);
    if (!result.ok) {
      toast.push(result.error, 'error');
      setSelected(new Set());
      router.refresh();
      return;
    }
    toast.push(describeBulkOutcome(action, result), 'success');
    setSelected(new Set());
    router.refresh();
  };

  return (
    <>
      <ModerationShell
        title="উত্তর মডারেশন"
        description="কমিউনিটি Q&A-তে জমা হওয়া উত্তর — অনুমোদিত হলেই সাইটে দেখা যাবে।"
        tabs={[
          { key: 'pending', href: '/moderation/answers?status=pending', label: 'অপেক্ষমাণ', count: counts.pending },
          { key: 'approved', href: '/moderation/answers?status=approved', label: 'অনুমোদিত', count: counts.approved },
          { key: 'rejected', href: '/moderation/answers?status=rejected', label: 'প্রত্যাখ্যাত', count: counts.rejected },
        ]}
        activeTab={tab}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="🔍 উত্তর বা প্রশ্ন খুঁজুন..."
        items={filtered}
        itemKey={(a) => a.id}
        selectedIds={selected}
        onToggleSelect={toggleSelect}
        bulkBusy={bulkBusy}
        bulkActions={
          tab === 'pending'
            ? [
                { label: '✅ সব অনুমোদন করুন', onClick: () => setBulkConfirm('approve'), variant: 'primary' },
                { label: '❌ সব প্রত্যাখ্যান', onClick: () => setBulkConfirm('reject'), variant: 'danger' },
              ]
            : []
        }
        emptyMessage={tab === 'pending' ? '🎉 এই মুহূর্তে অনুমোদনের অপেক্ষায় কোনো উত্তর নেই' : 'এই তালিকায় কোনো উত্তর নেই'}
        renderItem={(a, { selected: isSelected, onToggleSelect: toggle }) => (
          <div key={a.id} className="rounded-xl border border-admin-border bg-white p-4">
            <div className="flex items-start gap-1">
              {tab === 'pending' && (
                <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={toggle}
                    aria-label="নির্বাচন করুন"
                    className="h-5 w-5 rounded border-admin-border"
                  />
                </label>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-admin-small text-neutral-500">
                  ❓ {a.question_title ?? 'প্রশ্নটি পাওয়া যায়নি'}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-admin-body text-neutral-900">{a.body}</p>
                <p className="mt-1 text-admin-small text-neutral-500">
                  {a.author_name?.trim() || 'নামহীন'} · {new Date(a.created_at).toLocaleDateString('bn-IN')}
                </p>
                {a.status === 'pending' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => runSingle(a, 'approve')}
                      disabled={busyId === a.id}
                      className="min-h-[44px] rounded-md bg-life-600 px-4 text-admin-small font-semibold text-white hover:bg-life-700 disabled:opacity-50"
                    >
                      ✅ অনুমোদন করুন
                    </button>
                    <button
                      onClick={() => setRejectTarget(a)}
                      disabled={busyId === a.id}
                      className="min-h-[44px] rounded-md bg-emergency-600 px-4 text-admin-small font-semibold text-white hover:bg-emergency-700 disabled:opacity-50"
                    >
                      ❌ প্রত্যাখ্যান করুন
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      />

      <ConfirmDialog
        open={!!rejectTarget}
        title="উত্তর প্রত্যাখ্যান করবেন?"
        description="কারণ (ঐচ্ছিক, শুধু অভ্যন্তরীণ রেকর্ডের জন্য):"
        confirmLabel="প্রত্যাখ্যান করুন"
        variant="danger"
        busy={busyId !== null && busyId === rejectTarget?.id}
        onConfirm={confirmReject}
        onCancel={() => {
          setRejectTarget(null);
          setRejectReason('');
        }}
      >
        <textarea
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="যেমন: স্প্যাম, ভুল তথ্য, অপ্রাসঙ্গিক..."
          className="mt-2 w-full rounded-md border border-admin-border bg-white px-3 py-2 text-admin-small outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={bulkConfirm !== null}
        title={
          bulkConfirm === 'approve'
            ? `${selected.size} টি উত্তর অনুমোদন করবেন?`
            : `${selected.size} টি উত্তর প্রত্যাখ্যান করবেন?`
        }
        description="এই পরিবর্তন এখনই কার্যকর হবে। যেগুলো আগেই প্রক্রিয়া করা হয়েছে সেগুলো বাদ যাবে।"
        confirmLabel={bulkConfirm === 'approve' ? 'সব অনুমোদন করুন' : 'সব প্রত্যাখ্যান করুন'}
        variant={bulkConfirm === 'approve' ? 'info' : 'danger'}
        busy={bulkBusy}
        onConfirm={() => bulkConfirm && runBulk(bulkConfirm)}
        onCancel={() => setBulkConfirm(null)}
      />
    </>
  );
}
