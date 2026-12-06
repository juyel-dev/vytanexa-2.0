'use client';

import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { copy } from '../copy';
import { BTN_PRIMARY, BTN_SECONDARY } from '../tones';

export function NewTokenNotice({ token, onDismiss }: { token: string; onDismiss: () => void }) {
  const c = copy.access;
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-admin-h3 text-amber-900">{c.newTokenTitle}</h3>
          <p className="mt-0.5 text-admin-small text-amber-900">{c.newTokenBody}</p>
          <code className="mt-2 block break-all rounded-md bg-white p-2 text-admin-small text-neutral-900 ring-1 ring-amber-200">{token}</code>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => {
                void navigator.clipboard?.writeText(token);
                setCopied(true);
              }}
            >
              {copied ? c.copied : c.copy}
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={onDismiss}>
              {c.dismiss}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
