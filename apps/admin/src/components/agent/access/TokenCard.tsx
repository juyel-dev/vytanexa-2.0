'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { connectionKind, shortId } from '@/lib/agent-format';
import { SCOPE_META } from '@/lib/agent-labels';
import type { AgentScope, OperationView, TokenView } from '@/lib/agent-types';
import { DateText, RelativeTime } from '../RelativeTime';
import { agentFetch } from '../api';
import { copy } from '../copy';
import { BTN_LINK, BTN_SECONDARY, CARD, FOCUS_RING } from '../tones';
import { GrantsTable } from './GrantsTable';
import { PresetPicker } from './PresetPicker';

export function TokenCard({ token: t, operations }: { token: TokenView; operations: OperationView[] }) {
  const c = copy.access;
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState('');
  const { kind, displayName } = connectionKind(t.name);
  const dead = !t.is_active || Boolean(t.revoked_at) || t.expired;

  async function revoke() {
    setBusy(true);
    const res = await agentFetch('/api/admin/agent/tokens', 'PATCH', { id: t.id });
    setBusy(false);
    setConfirmRevoke(false);
    if (!res.ok) toast.push(`${c.revokeFailed}: ${res.message}`, 'error');
    else {
      toast.push(c.revokedDone);
      router.refresh();
    }
  }

  async function saveLabel() {
    const res = await agentFetch('/api/admin/agent/tokens', 'PUT', { id: t.id, name: label });
    if (!res.ok) toast.push(`${c.renameFailed}: ${res.message}`, 'error');
    else {
      toast.push(c.renamed);
      setEditing(false);
      router.refresh();
    }
  }

  return (
    <article className={`${CARD} p-4 ${dead ? 'opacity-75' : ''}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {editing ? (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void saveLabel(); }}>
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} aria-label={c.rename} className={`rounded-md border border-neutral-300 px-2 py-1 text-admin-small ${FOCUS_RING}`} />
            <button type="submit" className={BTN_SECONDARY}>{c.renameSave}</button>
            <button type="button" onClick={() => setEditing(false)} className={BTN_LINK}>{copy.common.cancel}</button>
          </form>
        ) : (
          <>
            <h3 className="text-admin-h3 text-neutral-900">{displayName}</h3>
            <button type="button" onClick={() => { setLabel(displayName); setEditing(true); }} className={`${BTN_LINK} text-[12px] ${FOCUS_RING}`}>{c.rename}</button>
          </>
        )}
        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[12px] text-neutral-600 ring-1 ring-neutral-200">{kind === 'oauth' ? c.oauth : c.apiToken}</span>
        <span className="font-mono text-[12px] text-neutral-400" title={t.id}>
          #{shortId(t.id)}
        </span>
        {t.revoked_at || !t.is_active ? <StatusBadge label={c.revoked} color="rejected" /> : t.expired ? <StatusBadge label={c.expired} color="neutral" /> : <StatusBadge label={c.active} color="approved" />}
      </header>

      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-admin-small text-neutral-600">
        <div className="flex gap-1">
          <dt className="text-neutral-500">{c.connected}</dt>
          <dd><DateText iso={t.created_at} /></dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-neutral-500">{c.lastUsed}</dt>
          <dd>{t.last_used_at ? <RelativeTime iso={t.last_used_at} /> : c.never}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-neutral-500">{c.expiresLabel}</dt>
          <dd>{t.expires_at ? <DateText iso={t.expires_at} /> : c.noExpiry}</dd>
        </div>
        <div>{c.dailyCap(t.daily_action_cap)}</div>
        {t.client_id && (
          <div className="flex gap-1" title={c.clientIdHint}>
            <dt className="text-neutral-500">{c.clientIdLabel}</dt>
            <dd className="font-mono">…{t.client_id.slice(-6)}</dd>
          </div>
        )}
      </dl>

      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={c.createScopes}>
        {t.scopes.map((s) => (
          <li key={s} title={SCOPE_META[s as AgentScope]?.hint} className="rounded-md bg-brand-50 px-2 py-0.5 text-[12px] font-medium text-brand-700">
            {SCOPE_META[s as AgentScope]?.label ?? s}
          </li>
        ))}
      </ul>

      {!dead && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${BTN_SECONDARY} gap-1.5`}>
            {open ? c.hidePermissions : c.managePermissions}
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          <button type="button" onClick={() => setConfirmRevoke(true)} className={`ml-auto ${BTN_LINK} !text-emergency-700 ${FOCUS_RING}`}>
            {c.revoke}
          </button>
        </div>
      )}

      {open && !dead && (
        <div className="mt-4 flex flex-col gap-6 border-t border-neutral-100 pt-4">
          <PresetPicker tokenId={t.id} />
          <GrantsTable token={t} operations={operations} />
        </div>
      )}

      <ConfirmDialog
        open={confirmRevoke}
        variant="danger"
        title={c.revokeTitle(displayName)}
        description={c.revokeBody}
        confirmLabel={c.revoke}
        cancelLabel={copy.common.cancel}
        busy={busy}
        busyLabel={c.revoking}
        onCancel={() => setConfirmRevoke(false)}
        onConfirm={() => void revoke()}
      />
    </article>
  );
}
