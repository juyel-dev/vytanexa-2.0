'use client';

import { useMemo, useState } from 'react';
import { connectionKind } from '@/lib/agent-format';
import { MODE_META } from '@/lib/agent-labels';
import type { OperationView, TokenView } from '@/lib/agent-types';
import { copy } from '../copy';
import { CARD } from '../tones';
import { CreateTokenForm } from './CreateTokenForm';
import { NewTokenNotice } from './NewTokenNotice';
import { TokenCard } from './TokenCard';

/** Agents & access tab: who is connected, what each may do, and how to add or remove one. */
export function AccessPanel({ tokens, operations }: { tokens: TokenView[]; operations: OperationView[] }) {
  const c = copy.access;
  const [newToken, setNewToken] = useState<string | null>(null);

  const { live, dead } = useMemo(() => {
    const isDead = (t: TokenView) => !t.is_active || Boolean(t.revoked_at) || t.expired;
    return { live: tokens.filter((t) => !isDead(t)), dead: tokens.filter(isDead) };
  }, [tokens]);

  // Several connections with the same display name are indistinguishable at a glance — say so.
  const duplicates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of live) {
      const n = connectionKind(t.name).displayName;
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return [...counts.entries()].filter(([, n]) => n > 1);
  }, [live]);

  return (
    <section className="flex flex-col gap-5">
      <div className={`${CARD} p-4`}>
        <h2 className="text-admin-h3 text-neutral-900">{c.legendTitle}</h2>
        <p className="mt-0.5 text-admin-small text-neutral-600">{c.legendBody}</p>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          {(['approve', 'allow', 'deny'] as const).map((m) => (
            <div key={m}>
              <dt className="text-admin-small font-semibold text-neutral-900">{MODE_META[m].label}</dt>
              <dd className="text-admin-small text-neutral-600">{MODE_META[m].hint}</dd>
            </div>
          ))}
        </dl>
      </div>

      {newToken && <NewTokenNotice token={newToken} onDismiss={() => setNewToken(null)} />}

      {duplicates.map(([name, n]) => (
        <p key={name} className="rounded-md bg-amber-50 px-3 py-2 text-admin-small text-amber-900">
          {c.duplicateHint(name, n)}
        </p>
      ))}

      {live.length === 0 && <p className={`${CARD} px-4 py-8 text-center text-admin-body text-neutral-500`}>{c.empty}</p>}
      {live.map((t) => (
        <TokenCard key={t.id} token={t} operations={operations} />
      ))}

      {dead.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer text-admin-small font-medium text-neutral-600 hover:underline">{c.revokedHeading(dead.length)}</summary>
          <div className="mt-3 flex flex-col gap-3">
            {dead.map((t) => (
              <TokenCard key={t.id} token={t} operations={operations} />
            ))}
          </div>
        </details>
      )}

      <CreateTokenForm onCreated={setNewToken} />
    </section>
  );
}
