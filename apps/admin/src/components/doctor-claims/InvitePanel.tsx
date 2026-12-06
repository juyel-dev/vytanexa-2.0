'use client';

import { useEffect, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { COPY } from './copy';

type Hit = { id: string; name: string };
type Created = { url: string; expires_at: string; message: string };

export function InvitePanel() {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Hit | null>(null);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  useEffect(() => {
    if (picked || query.trim().length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/admin/entity-search?type=doctor&q=${encodeURIComponent(query.trim())}`).catch(() => null);
      const d = res && res.ok ? await res.json().catch(() => null) : null;
      setHits(d?.results ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [query, picked]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.push(COPY.invite.copied, 'success');
    } catch {
      toast.push('Copy failed', 'error');
    }
  };

  const create = async () => {
    if (!picked) return;
    setBusy(true);
    const res = await fetch('/api/admin/doctor-invites', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ doctor_id: picked.id, days }),
    }).catch(() => null);
    setBusy(false);
    const d = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !d?.url) {
      toast.push(d?.error ?? COPY.invite.failed, 'error');
      return;
    }
    setCreated(d as Created);
  };

  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-4">
      <h2 className="text-admin-h2 text-neutral-900">{COPY.invite.title}</h2>
      <p className="mt-1 text-[13px] text-neutral-500">{COPY.invite.help}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_140px_auto] sm:items-end">
        <div className="relative">
          <label className="text-[13px] text-neutral-600" htmlFor="invite-doctor">{COPY.invite.search}</label>
          <input
            id="invite-doctor"
            value={picked ? picked.name : query}
            onChange={(e) => {
              setPicked(null);
              setCreated(null);
              setQuery(e.target.value);
            }}
            className="mt-1 min-h-[44px] w-full rounded-lg border border-neutral-300 px-3 text-admin-body"
            autoComplete="off"
          />
          {hits.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full rounded-lg border border-neutral-200 bg-white shadow-lg">
              {hits.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPicked(h);
                      setHits([]);
                    }}
                    className="min-h-[44px] w-full px-3 text-left text-admin-body hover:bg-neutral-50"
                  >
                    {h.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <label className="text-[13px] text-neutral-600" htmlFor="invite-days">{COPY.invite.days}</label>
          <input
            id="invite-days"
            type="number"
            min={1}
            max={30}
            value={days}
            onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 7)))}
            className="mt-1 min-h-[44px] w-full rounded-lg border border-neutral-300 px-3 text-admin-body"
          />
        </div>
        <button
          type="button"
          disabled={!picked || busy}
          onClick={create}
          className="min-h-[44px] rounded-lg bg-brand-600 px-4 text-admin-body text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {busy ? COPY.invite.creating : COPY.invite.create}
        </button>
      </div>

      {created && (
        <div className="mt-4 rounded-lg bg-neutral-50 p-3">
          <p className="break-all text-[13px] text-neutral-800">{created.url}</p>
          <p className="mt-1 text-[12px] text-neutral-500">
            {COPY.invite.expires} {new Date(created.expires_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. {COPY.invite.onceNote}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => copy(created.url)} className="min-h-[44px] rounded-lg border border-neutral-300 px-3 text-admin-body hover:bg-white">
              {COPY.invite.copyLink}
            </button>
            <button type="button" onClick={() => copy(created.message)} className="min-h-[44px] rounded-lg border border-neutral-300 px-3 text-admin-body hover:bg-white">
              {COPY.invite.copyMessage}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
