'use client';

import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { BroadcastRow, type Broadcast } from './BroadcastRow';
import type { DeliveryReport } from '@/lib/push-report';

type Personal = { id: string; type: string; title: string; body: string; target_user_id: string | null; created_at: string };

export function NotificationsManager({ broadcasts, personals, tab, reports = {}, retryAt = {} }: { broadcasts: Broadcast[]; personals: Personal[]; tab: 'broadcasts' | 'personal'; reports?: Record<string, DeliveryReport>; retryAt?: Record<string, string | null> }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState<'general' | 'emergency'>('general');
  const [targetUrl, setTargetUrl] = useState('');
  const [showBanner, setShowBanner] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [mode, setMode] = useState<'now' | 'draft' | 'schedule'>('now');
  const [publishAt, setPublishAt] = useState('');
  const [busy, setBusy] = useState(false);

  const handleDispatch = async () => {
    setBusy(true);
    const res = await fetch('/api/admin/notifications/dispatch', { method: 'POST' }).catch(() => null);
    setBusy(false);
    const d = res ? await res.json().catch(() => null) as { due?: number; sent?: number; failed?: number; error?: string } | null : null;
    if (!res || !res.ok) { toast.push(d?.error ?? 'ডিসপ্যাচ ব্যর্থ', 'error'); return; }
    toast.push(d?.due ? `${d.sent ?? 0}টি ঘোষণার push গেছে, ${d.failed ?? 0}টি ব্যর্থ` : 'এখন ডিসপ্যাচের মতো কিছু নেই', 'success');
    setTimeout(() => location.reload(), 1500);
  };

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) { toast.push('শিরোনাম ও বিবরণ দিন', 'error'); return; }
    if (mode === 'schedule' && !publishAt) { toast.push('প্রকাশের সময় দিন', 'error'); return; }
    setBusy(true);
    const res = await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        title: title.trim(),
        body: body.trim(),
        target_url: targetUrl.trim() || undefined,
        show_as_banner: showBanner,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        mode,
        publish_at: publishAt ? new Date(publishAt).toISOString() : null,
      }),
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => null) : null;
      toast.push(d?.error ?? 'পাঠানো যায়নি', 'error');
      return;
    }
    const d = await res.json().catch(() => null) as { push?: { configured?: boolean; sent?: number; failed?: number; removed?: number; skipped?: number; optedOut?: number; error?: string } } | null;
    const push = d?.push;
    let pushMsg = '';
    if (push?.error) pushMsg = ` · ⚠️ Push ব্যর্থ: ${push.error}`;
    else if (push && push.configured === false) pushMsg = ' · Push সেটআপ নেই (FCM বা VAPID key দিন)';
    else if (push && push.configured) {
      pushMsg = ` · 📲 ${push.sent ?? 0} ডিভাইসে push পাঠানো হয়েছে`;
      if (push.failed) pushMsg += `, ${push.failed} ব্যর্থ`;
      if (push.optedOut) pushMsg += `, ${push.optedOut} জন বন্ধ রেখেছেন (বাদ)`;
      if (push.skipped) pushMsg += `, ${push.skipped} বাকি (সময় শেষ)`;
    }
    if (mode === 'draft') toast.push('✅ ড্রাফট সংরক্ষিত হয়েছে', 'success');
    else if (mode === 'schedule') toast.push('✅ নির্ধারিত সময়ে প্রকাশ হবে (push পরবর্তী ডিসপ্যাচ রানে যাবে)', 'success');
    else toast.push(`✅ নোটিফিকেশন পাঠানো হয়েছে${pushMsg}`, push?.error ? 'error' : 'success');
    setTitle(''); setBody(''); setTargetUrl(''); setShowBanner(false); setExpiresAt(''); setMode('now'); setPublishAt('');
    // Reload after a beat so the push summary above stays readable.
    setTimeout(() => location.reload(), 2500);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <a href="/notifications" className={`h-9 rounded-lg px-4 text-admin-body font-medium ${tab === 'broadcasts' ? 'bg-brand-600 text-white' : 'border border-admin-border bg-white text-neutral-700 hover:bg-neutral-50'}`}>পাঠানো ঘোষণা</a>
        <a href="/notifications?tab=personal" className={`h-9 rounded-lg px-4 text-admin-body font-medium ${tab === 'personal' ? 'bg-brand-600 text-white' : 'border border-admin-border bg-white text-neutral-700 hover:bg-neutral-50'}`}>ব্যক্তিগত লগ</a>
      </div>

      {tab === 'broadcasts' ? (
        <>
          <div className="rounded-xl border border-admin-border bg-white p-4">
            <h2 className="text-admin-h3 text-neutral-900">নতুন ঘোষণা পাঠান</h2>
            <div className="mt-3 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-admin-small font-medium text-neutral-700">ধরন</span>
                <select value={type} onChange={(e) => setType(e.target.value as 'general' | 'emergency')} className="h-9 rounded-md border border-admin-border bg-white px-2 text-admin-body">
                  <option value="general">সাধারণ</option>
                  <option value="emergency">জরুরি</option>
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="text-admin-small font-medium text-neutral-700">শিরোনাম *</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ডেঙ্গু সতর্কতা" className="h-9 rounded-md border border-admin-border px-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100" /></label>
              <label className="flex flex-col gap-1"><span className="text-admin-small font-medium text-neutral-700">বিবরণ *</span><textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="বিবরণ লিখুন..." className="rounded-md border border-admin-border px-3 py-2 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100" /></label>
              <label className="flex flex-col gap-1"><span className="text-admin-small font-medium text-neutral-700">লক্ষ্য URL (ঐচ্ছিক)</span><input value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="/emergency বা https://..." className="h-9 rounded-md border border-admin-border px-3 text-admin-body outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100" /></label>
              <label className="flex items-center gap-2 text-admin-body text-neutral-700"><input type="checkbox" checked={showBanner} onChange={(e) => setShowBanner(e.target.checked)} className="h-4 w-4" /> ব্যানার হিসেবে দেখাবে (S04 SEC-01)</label>
              <label className="flex flex-col gap-1"><span className="text-admin-small font-medium text-neutral-700">মেয়াদ শেষ (ঐচ্ছিক)</span><input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="h-9 rounded-md border border-admin-border px-3 text-admin-body" /></label>
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-admin-small font-medium text-neutral-700">কখন যাবে</legend>
                <div className="flex flex-wrap gap-4 text-admin-body text-neutral-700">
                  <label className="flex items-center gap-1.5"><input type="radio" name="mode" checked={mode === 'now'} onChange={() => setMode('now')} /> এখনই</label>
                  <label className="flex items-center gap-1.5"><input type="radio" name="mode" checked={mode === 'schedule'} onChange={() => setMode('schedule')} /> নির্ধারিত সময়ে</label>
                  <label className="flex items-center gap-1.5"><input type="radio" name="mode" checked={mode === 'draft'} onChange={() => setMode('draft')} /> ড্রাফট</label>
                </div>
                {mode !== 'now' && (
                  <label className="mt-1 flex flex-col gap-1">
                    <span className="text-admin-small text-neutral-600">{mode === 'schedule' ? 'প্রকাশের সময় *' : 'প্রকাশের সময় (ঐচ্ছিক)'}</span>
                    <input type="datetime-local" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} className="h-9 rounded-md border border-admin-border px-3 text-admin-body" />
                  </label>
                )}
                {mode === 'schedule' && <p className="text-admin-small text-neutral-500">অ্যাপে ঠিক সময়ে দেখাবে। push পাঠায় ডিসপ্যাচ রান (প্রতিদিন সকালে, বা নিচের “এখনই ডিসপ্যাচ” বাটনে)।</p>}
              </fieldset>
              <button onClick={handleSend} disabled={busy} className="h-10 self-start rounded-lg bg-brand-600 px-5 text-admin-body font-semibold text-white hover:bg-brand-700 disabled:opacity-50">{busy ? 'হচ্ছে...' : mode === 'draft' ? 'ড্রাফট সংরক্ষণ' : mode === 'schedule' ? 'নির্ধারণ করুন' : 'পাঠান'}</button>
            </div>
          </div>

          <div className="rounded-xl border border-admin-border bg-white">
            <div className="flex items-center justify-between px-4 py-2">
              <span className="text-admin-small font-medium text-neutral-500">ঘোষণা ({broadcasts.length})</span>
              <button onClick={handleDispatch} disabled={busy} className="h-7 rounded-md border border-admin-border bg-white px-2.5 text-admin-small text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">এখনই ডিসপ্যাচ (নির্ধারিতের push)</button>
            </div>
            <div className="divide-y divide-admin-border">
              {broadcasts.length === 0 ? <div className="px-4 py-8 text-center text-admin-body text-neutral-500">কোনো ঘোষণা নেই।</div> : broadcasts.map((b) => <BroadcastRow key={b.id} b={b} report={reports[b.id]} retryAt={retryAt[b.id] ?? null} />)}
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-admin-border bg-white">
          <div className="px-4 py-2 text-admin-small font-medium text-neutral-500">ব্যক্তিগত নোটিফিকেশন লগ ({personals.length}) — read-only, troubleshooting-এর জন্য</div>
          <div className="divide-y divide-admin-border">
            {personals.length === 0 ? <div className="px-4 py-8 text-center text-admin-body text-neutral-500">কোনো ব্যক্তিগত নোটিফিকেশন নেই।</div> : personals.map((p) => (
              <div key={p.id} className="px-4 py-3">
                <p className="text-admin-body font-medium text-neutral-900">💬 {p.title}</p>
                <p className="mt-1 text-admin-small text-neutral-600">{p.body}</p>
                <p className="mt-1 text-admin-small text-neutral-400">{new Date(p.created_at).toLocaleString('bn-IN')} · user {p.target_user_id?.slice(0, 8) ?? '—'}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
