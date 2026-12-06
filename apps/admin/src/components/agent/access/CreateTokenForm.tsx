'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast';
import { SCOPES, SCOPE_META } from '@/lib/agent-labels';
import type { AgentScope } from '@/lib/agent-types';
import { agentFetch } from '../api';
import { copy } from '../copy';
import { BTN_PRIMARY, CARD, FOCUS_RING, INPUT } from '../tones';

const EXPIRY_DAYS = [30, 90, 180, 365] as const;

export function CreateTokenForm({ onCreated }: { onCreated: (rawToken: string) => void }) {
  const c = copy.access;
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<AgentScope[]>(['read', 'propose']);
  const [days, setDays] = useState<number>(90);
  const [cap, setCap] = useState('200');
  const [busy, setBusy] = useState(false);

  const capNum = Number(cap);
  const capValid = Number.isInteger(capNum) && capNum >= 1 && capNum <= 5000;
  const canSubmit = name.trim().length > 0 && scopes.length > 0 && capValid && !busy;
  const toggle = (s: AgentScope) => setScopes((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  async function submit() {
    setBusy(true);
    const res = await agentFetch<{ token?: string }>('/api/admin/agent/tokens', 'POST', { name: name.trim(), scopes, expires_in_days: days, daily_action_cap: capNum });
    setBusy(false);
    if (!res.ok || !res.data.token) {
      toast.push(`${c.createFailed}${res.ok ? '' : `: ${res.message}`}`, 'error');
      return;
    }
    setName('');
    onCreated(res.data.token);
    router.refresh();
  }

  return (
    <details className={`${CARD} group`}>
      <summary className={`cursor-pointer list-none px-4 py-3 text-admin-h3 text-neutral-900 ${FOCUS_RING} rounded-xl`}>{c.createHeading}</summary>
      <div className="flex flex-col gap-4 border-t border-neutral-100 p-4">
        <p className="text-admin-small text-neutral-600">{c.createBody}</p>

        <label className="flex max-w-sm flex-col gap-1 text-admin-small font-medium text-neutral-700">
          {c.createName}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={c.createNamePlaceholder} className={`${INPUT} font-normal`} />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-admin-small font-medium text-neutral-700">{c.createScopes}</legend>
          {SCOPES.map((s) => (
            <label key={s} className="flex items-start gap-2 text-admin-small">
              <input type="checkbox" checked={scopes.includes(s)} onChange={() => toggle(s)} className={`mt-0.5 h-4 w-4 rounded border-neutral-300 ${FOCUS_RING}`} />
              <span>
                <span className="font-medium text-neutral-900">{SCOPE_META[s].label}</span>
                <span className="block text-neutral-500">{SCOPE_META[s].hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-admin-small font-medium text-neutral-700">
            {c.createExpiry}
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${INPUT} font-normal`}>
              {EXPIRY_DAYS.map((d) => (
                <option key={d} value={d}>
                  {c.days(d)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-admin-small font-medium text-neutral-700">
            {c.createCap}
            <input type="number" min={1} max={5000} value={cap} onChange={(e) => setCap(e.target.value)} aria-invalid={!capValid} className={`${INPUT} w-32 font-normal`} />
          </label>
        </div>

        <div>
          <button type="button" disabled={!canSubmit} onClick={() => void submit()} className={BTN_PRIMARY}>
            {busy ? c.creating : c.createSubmit}
          </button>
        </div>
      </div>
    </details>
  );
}
