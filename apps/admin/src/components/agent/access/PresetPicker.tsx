'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { PRESET_HELP, PRESET_IDS, PRESET_LABEL, type PresetId } from '@/lib/agent-presets';
import { agentFetch } from '../api';
import { copy } from '../copy';
import { FOCUS_RING } from '../tones';

export function PresetPicker({ tokenId }: { tokenId: string }) {
  const c = copy.access;
  const router = useRouter();
  const toast = useToast();
  const [pick, setPick] = useState<PresetId | null>(null);
  const [busy, setBusy] = useState(false);

  async function apply(preset: PresetId) {
    setBusy(true);
    const res = await agentFetch('/api/admin/agent/grants/preset', 'POST', { token_id: tokenId, preset });
    setBusy(false);
    setPick(null);
    if (!res.ok) toast.push(`${c.presetFailed}: ${res.message}`, 'error');
    else {
      toast.push(c.presetDone);
      router.refresh();
    }
  }

  return (
    <div>
      <h4 className="text-admin-h3 text-neutral-900">{c.presetsHeading}</h4>
      <p className="mt-0.5 text-admin-small text-neutral-500">{c.presetsHint}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {PRESET_IDS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setPick(id)}
            className={`rounded-lg border border-admin-border bg-white p-3 text-left hover:border-brand-600 hover:bg-neutral-50 ${FOCUS_RING}`}
          >
            <span className="block text-admin-body font-medium text-neutral-900">{PRESET_LABEL[id]}</span>
            <span className="mt-0.5 block text-admin-small text-neutral-600">{PRESET_HELP[id]}</span>
          </button>
        ))}
      </div>
      <ConfirmDialog
        open={pick !== null}
        variant="warning"
        title={pick ? c.presetConfirmTitle(PRESET_LABEL[pick]) : ''}
        description={pick ? `${PRESET_HELP[pick]} ${c.presetConfirmBody}` : ''}
        confirmLabel={c.presetApply}
        cancelLabel={copy.common.cancel}
        busy={busy}
        busyLabel={c.presetApplying}
        onCancel={() => setPick(null)}
        onConfirm={() => pick && void apply(pick)}
      />
    </div>
  );
}
