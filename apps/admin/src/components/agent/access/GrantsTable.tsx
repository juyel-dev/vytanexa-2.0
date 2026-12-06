'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast';
import { MODE_META, groupOperations, operationTitle } from '@/lib/agent-labels';
import type { GrantMode, OperationView, TokenView, Tier } from '@/lib/agent-types';
import { TierBadge } from '../TierBadge';
import { agentFetch } from '../api';
import { copy } from '../copy';
import { INPUT } from '../tones';

const MODES: GrantMode[] = ['approve', 'deny', 'allow'];

function GrantRow({ token, op }: { token: TokenView; op: OperationView }) {
  const c = copy.access;
  const toast = useToast();
  const router = useRouter();
  const [mode, setMode] = useState<GrantMode>(token.grants[op.id] ?? 'approve');
  const [busy, setBusy] = useState(false);
  const initialLimit = token.limits[op.id] ? String(token.limits[op.id]) : '';
  const [limit, setLimit] = useState(initialLimit);
  const [savedLimit, setSavedLimit] = useState(initialLimit);

  async function save(next: GrantMode, dailyLimit?: number | null) {
    setBusy(true);
    const res = await agentFetch('/api/admin/agent/grants', 'PUT', { token_id: token.id, operation: op.id, mode: next, ...(dailyLimit !== undefined ? { daily_limit: dailyLimit } : {}) });
    setBusy(false);
    if (!res.ok) toast.push(`${c.saveFailed}: ${res.message}`, 'error');
    else {
      toast.push(c.saved);
      router.refresh();
    }
    return res.ok;
  }

  async function changeMode(next: GrantMode) {
    const prev = mode;
    setMode(next);
    if (!(await save(next))) setMode(prev);
    else if (next !== 'allow') {
      setLimit('');
      setSavedLimit('');
    }
  }

  async function commitLimit() {
    if (limit === savedLimit) return;
    const n = limit.trim() === '' ? null : Number(limit);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 1000)) {
      toast.push(c.limitInvalid, 'error');
      setLimit(savedLimit);
      return;
    }
    if (await save('allow', n)) setSavedLimit(limit);
    else setLimit(savedLimit);
  }

  const options = op.tier === 'critical' ? MODES.filter((m) => m !== 'allow') : MODES;

  return (
    <li className="grid gap-2 px-3 py-2.5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-admin-body font-medium text-neutral-900">{operationTitle(op.id)}</span>
          <TierBadge tier={op.tier} />
        </div>
        <p className="mt-0.5 text-admin-small text-neutral-500">
          <span className="font-mono">{op.id}</span> — {op.summary}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`mode-${token.id}-${op.id}`}>
          {c.modeLabel}: {operationTitle(op.id)}
        </label>
        <select
          id={`mode-${token.id}-${op.id}`}
          value={mode}
          disabled={busy}
          title={MODE_META[mode].hint}
          onChange={(e) => void changeMode(e.target.value as GrantMode)}
          className={`${INPUT} h-8 pr-6 text-admin-small ${mode === 'deny' ? 'text-emergency-700' : mode === 'allow' ? 'text-life-700' : ''}`}
        >
          {options.map((m) => (
            <option key={m} value={m}>
              {MODE_META[m].label}
            </option>
          ))}
        </select>
        {mode === 'allow' && (
          <label className="flex items-center gap-1.5 text-admin-small text-neutral-600" title={c.limitHint}>
            {c.dailyLimit}
            <input
              type="number"
              min={1}
              max={1000}
              inputMode="numeric"
              value={limit}
              disabled={busy}
              placeholder={c.limitPlaceholder}
              onChange={(e) => setLimit(e.target.value)}
              onBlur={() => void commitLimit()}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className={`${INPUT} h-8 w-24 px-2 text-admin-small`}
            />
          </label>
        )}
      </div>
    </li>
  );
}

export function GrantsTable({ token, operations }: { token: TokenView; operations: OperationView[] }) {
  const c = copy.access;
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<'all' | Tier>('all');

  const counts = useMemo(() => {
    let auto = 0, blocked = 0;
    for (const op of operations) {
      const m = token.grants[op.id];
      if (m === 'allow') auto += 1;
      else if (m === 'deny') blocked += 1;
    }
    return { auto, blocked, approval: operations.length - auto - blocked };
  }, [operations, token.grants]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = operations.filter(
      (op) => (tier === 'all' || op.tier === tier) && (!q || `${operationTitle(op.id)} ${op.id} ${op.summary}`.toLowerCase().includes(q))
    );
    return groupOperations(filtered);
  }, [operations, query, tier]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto text-admin-h3 text-neutral-900">{c.permissionsHeading}</h4>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={c.searchPlaceholder} aria-label={c.searchPlaceholder} className={`${INPUT} h-8 w-56 text-admin-small`} />
        <select value={tier} onChange={(e) => setTier(e.target.value as 'all' | Tier)} aria-label={c.allImpacts} className={`${INPUT} h-8 text-admin-small`}>
          <option value="all">{c.allImpacts}</option>
          <option value="standard">Standard</option>
          <option value="high">High impact</option>
          <option value="critical">Critical</option>
        </select>
      </div>
      <p className="mt-1 text-admin-small text-neutral-500">{c.summaryLine(counts.auto, counts.blocked, counts.approval)}</p>

      {groups.length === 0 && <p className="mt-4 text-admin-body text-neutral-500">{c.noMatches}</p>}
      <div className="mt-3 flex flex-col gap-3">
        {groups.map((g) => (
          <section key={g.id} className="overflow-hidden rounded-lg border border-admin-border">
            <h5 className="bg-neutral-50 px-3 py-1.5 text-admin-small font-semibold uppercase tracking-wide text-neutral-600">
              {g.title} <span className="font-normal text-neutral-400">· {g.items.length}</span>
            </h5>
            <ul className="divide-y divide-neutral-100">
              {g.items.map((op) => (
                <GrantRow key={`${token.id}:${op.id}`} token={token} op={op} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
