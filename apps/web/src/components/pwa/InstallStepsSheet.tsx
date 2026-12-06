'use client';

import { Check, Share, SquarePlus } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { BottomSheet } from '@/components/ui/BottomSheet';

/** iPhone/iPad have no install API: show the three Safari steps. */
export function InstallStepsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT('pwa.install');
  const steps = [
    { Icon: Share, text: t('iosStep1') },
    { Icon: SquarePlus, text: t('iosStep2') },
    { Icon: Check, text: t('iosStep3') },
  ];

  return (
    <BottomSheet open={open} onClose={onClose} title={t('iosTitle')}>
      <ol className="space-y-3 px-1 pb-2">
        {steps.map(({ Icon, text }, i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl bg-neutral-50 px-3 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 shadow-sm">
              <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="text-[14px] text-neutral-800">
              <span className="mr-1.5 font-semibold text-neutral-500">{i + 1}.</span>
              {text}
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={onClose}
        className="mt-3 h-11 w-full rounded-xl bg-brand-600 text-[14px] font-semibold text-white active:bg-brand-700"
      >
        {t('gotIt')}
      </button>
    </BottomSheet>
  );
}
