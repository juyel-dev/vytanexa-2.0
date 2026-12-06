'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { deliveryState, type DeliveryState } from '@/lib/notification-schedule';
import { canRetry, type DeliveryReport } from '@/lib/push-report';

export type Broadcast = {
  id: string; type: string; title: string; body: string; target_url: string | null;
  show_as_banner: boolean; is_active: boolean; is_draft: boolean; publish_at: string | null;
  push_dispatched_at: string | null; expires_at: string | null; created_at: string;
};

const STATE_LABEL: Record<DeliveryState, { text: string; cls: string }> = {
  draft: { text: 'ড্রাফট', cls: 'bg-neutral-100 text-neutral-600' },
  scheduled: { text: 'নির্ধারিত', cls: 'bg-blue-100 text-blue-700' },
  live: { text: 'চালু', cls: 'bg-green-100 text-green-700' },
  expired: { text: 'মেয়াদ শেষ', cls: 'bg-neutral-100 text-neutral-500' },
  inactive: { text: 'নিষ্ক্রিয়', cls: 'bg-amber-100 text-amber-700' },
};

/** datetime-local value (local time) for an ISO timestamp. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const inputCls = 'h-9 rounded-md border border-admin-border px-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100';
const btnCls = 'h-8 rounded-md border border-admin-border bg-white px-3 text-admin-small font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50';

/** One announcement with its lifecycle state and the management actions that apply to that state. */
export function BroadcastRow({ b, report, retryAt = null }: { b: Broadcast; report?: DeliveryReport; retryAt?: string | null }) {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'expire' | null>(null);
  const [title, setTitle] = useState(b.title);
  const [body, setBody] = useState(b.body);
  const [url, setUrl] = useState(b.target_url ?? '');
  const [banner, setBanner] = useState(b.show_as_banner);
  const [expires, setExpires] = useState(toLocalInput(b.expires_at));
  const [publishAt, setPublishAt] = useState(toLocalInput(b.publish_at));

  const state = deliveryState(b);
  const pushSent = !!b.push_dispatched_at;
  const canReschedule = !pushSent && (state === 'draft' || state === 'scheduled');

  const call = async (method: 'PATCH' | 'DELETE', payload?: unknown, okMessage = 'হয়েছে') => {
    setBusy(true);
    const res = await fetch(`/api/admin/notifications/${b.id}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
    }).catch(() => null);
    setBusy(false);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok) {
      toast.push(data?.error ?? 'সম্পন্ন করা যায়নি', 'error');
      return false;
    }
    toast.push(okMessage, 'success');
    router.refresh();
    return true;
  };

  const retry = async () => {
    setBusy(true);
    const res = await fetch(`/api/admin/notifications/${b.id}/retry`, { method: 'POST' }).catch(() => null);
    setBusy(false);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok) {
      const msg: Record<string, string> = { cooldown: 'কিছুক্ষণ আগেই চেষ্টা হয়েছে, ৫ মিনিট পরে আবার দিন', not_sent: 'এখনো push পাঠানো হয়নি', not_live: 'ঘোষণাটি এখন চালু নয়' };
      toast.push(msg[data?.error as string] ?? data?.error ?? 'আবার পাঠানো যায়নি', 'error');
      return;
    }
    toast.push(`আবার পাঠানো: সফল ${data.sent ?? 0}, ব্যর্থ ${data.failed ?? 0}`, 'success');
    router.refresh();
  };

  const retryable = report && state !== 'expired' && state !== 'inactive' && canRetry(report, b.push_dispatched_at, retryAt).ok;

  const save = async () => {
    const payload: Record<string, unknown> = {
      title, body, target_url: url, show_as_banner: banner,
      expires_at: expires ? new Date(expires).toISOString() : null,
    };
    if (canReschedule) payload.publish_at = publishAt ? new Date(publishAt).toISOString() : null;
    if (await call('PATCH', payload, 'সংরক্ষিত হয়েছে')) setEditing(false);
  };

  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="text-admin-body font-medium text-neutral-900">{b.type === 'emergency' ? '🚨' : 'ℹ️'} {b.title}</p>
        <span className={`rounded-full px-1.5 py-0.5 text-[11px] ${STATE_LABEL[state].cls}`}>{STATE_LABEL[state].text}</span>
        {b.show_as_banner && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-700">ব্যানার</span>}
        {pushSent && <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">push পাঠানো</span>}
      </div>
      <p className="mt-1 text-admin-small text-neutral-600">{b.body}</p>
      <p className="mt-1 text-admin-small text-neutral-400">
        {new Date(b.created_at).toLocaleString('bn-IN')}
        {b.publish_at ? ` · প্রকাশ ${new Date(b.publish_at).toLocaleString('bn-IN')}` : ''}
        {b.target_url ? ` · ${b.target_url}` : ''}
        {b.expires_at ? ` · মেয়াদ ${new Date(b.expires_at).toLocaleString('bn-IN')}` : ''}
      </p>

      {pushSent && report && report.targeted > 0 && (
        <p className="mt-1 text-admin-small text-neutral-600">
          push: সফল {report.sent} · ব্যর্থ {report.failed} · বাকি {report.skipped} · মেয়াদোত্তীর্ণ ডিভাইস বাদ {report.removed}
          {retryable ? <> · <button onClick={retry} disabled={busy} className="font-medium text-brand-700 underline disabled:opacity-50">ব্যর্থগুলো আবার পাঠান ({report.retryable})</button></> : null}
        </p>
      )}

      {editing ? (
        <div className="mt-3 flex flex-col gap-2 rounded-lg border border-admin-border bg-neutral-50 p-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="শিরোনাম" className={inputCls} />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} aria-label="বিবরণ" className="rounded-md border border-admin-border px-3 py-2 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="লক্ষ্য URL" aria-label="লক্ষ্য URL" className={inputCls} />
          <label className="flex items-center gap-2 text-admin-body text-neutral-700"><input type="checkbox" checked={banner} onChange={(e) => setBanner(e.target.checked)} className="h-4 w-4" /> ব্যানার হিসেবে দেখাবে</label>
          {canReschedule && (
            <label className="flex flex-col gap-1"><span className="text-admin-small text-neutral-600">প্রকাশের সময় (ফাঁকা = ড্রাফট)</span><input type="datetime-local" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} className={inputCls} /></label>
          )}
          <label className="flex flex-col gap-1"><span className="text-admin-small text-neutral-600">মেয়াদ শেষ</span><input type="datetime-local" value={expires} onChange={(e) => setExpires(e.target.value)} className={inputCls} /></label>
          {pushSent && <p className="text-admin-small text-amber-700">লেখা বদলালে অ্যাপে নতুন লেখা দেখাবে; যে ডিভাইসে push চলে গেছে সেখানে আগের লেখা থেকে যাবে।</p>}
          <div className="flex gap-2">
            <button onClick={save} disabled={busy} className="h-8 rounded-md bg-brand-600 px-4 text-admin-small font-semibold text-white hover:bg-brand-700 disabled:opacity-50">সংরক্ষণ</button>
            <button onClick={() => setEditing(false)} disabled={busy} className={btnCls}>বাতিল</button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(state === 'draft' || state === 'scheduled') && (
            <button onClick={() => call('PATCH', { action: 'publish_now' }, 'এখনই প্রকাশ হয়েছে')} disabled={busy} className="h-8 rounded-md bg-brand-600 px-3 text-admin-small font-semibold text-white hover:bg-brand-700 disabled:opacity-50">এখনই প্রকাশ</button>
          )}
          <button onClick={() => setEditing(true)} disabled={busy} className={btnCls}>সম্পাদনা</button>
          {state === 'live' && <button onClick={() => setConfirm('expire')} disabled={busy} className={btnCls}>এখনই মেয়াদ শেষ</button>}
          {(state === 'live' || state === 'scheduled') && <button onClick={() => call('PATCH', { is_active: false }, 'নিষ্ক্রিয় হয়েছে')} disabled={busy} className={btnCls}>নিষ্ক্রিয়</button>}
          {state === 'inactive' && <button onClick={() => call('PATCH', { is_active: true }, 'সক্রিয় হয়েছে')} disabled={busy} className={btnCls}>সক্রিয়</button>}
          <button onClick={() => setConfirm('delete')} disabled={busy} className="h-8 rounded-md border border-red-200 bg-white px-3 text-admin-small font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">মুছুন</button>
        </div>
      )}

      <ConfirmDialog
        open={confirm === 'delete'}
        title="ঘোষণা মুছবেন?"
        description={`"${b.title}" স্থায়ীভাবে মুছে যাবে। অডিট লগে এর কপি থাকবে। যে ডিভাইসে push চলে গেছে সেখান থেকে তা ফেরানো যাবে না।`}
        confirmLabel="মুছুন"
        variant="danger"
        busy={busy}
        onConfirm={async () => { await call('DELETE', undefined, 'মুছে ফেলা হয়েছে'); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'expire'}
        title="এখনই মেয়াদ শেষ করবেন?"
        description={`"${b.title}" ব্যবহারকারীদের কাছে আর দেখাবে না।`}
        confirmLabel="মেয়াদ শেষ করুন"
        variant="warning"
        busy={busy}
        onConfirm={async () => { await call('PATCH', { action: 'expire_now' }, 'মেয়াদ শেষ করা হয়েছে'); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
