'use client';

import { Download } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { InstallStepsSheet } from '@/components/pwa/InstallStepsSheet';
import { useInstall } from '@/components/pwa/useInstall';

/**
 * Footer "Install app" button. Only rendered when installing is actually
 * possible (browser install prompt available, or iPhone/iPad where it opens the
 * Add-to-Home-Screen steps) and the app isn't installed yet, so it never shows
 * a dead button.
 */
export function FooterInstallButton() {
  const t = useT('footer');
  const { canInstall, install, stepsOpen, closeSteps } = useInstall();

  if (!canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 text-[13px] font-semibold text-neutral-700 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
      >
        <Download className="h-4 w-4" aria-hidden />
        {t('installApp')}
      </button>
      <InstallStepsSheet open={stepsOpen} onClose={closeSteps} />
    </>
  );
}
