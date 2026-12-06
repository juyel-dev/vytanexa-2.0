'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { Notice, BTN_OUTLINE } from '@/components/auth/ui';
import { portalErrorKey, type PortalErrorKey } from '@/lib/doctor-portal';

export function PendingClaim({ claimId, doctorName }: { claimId: string; doctorName: string | null }) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<PortalErrorKey | null>(null);

  const withdraw = async () => {
    setBusy(true);
    setErrorKey(null);
    const { error } = await createClient().rpc('withdraw_doctor_claim', { p_claim_id: claimId });
    setBusy(false);
    if (error) {
      setErrorKey(portalErrorKey(error.message));
      return;
    }
    router.refresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 py-8">
      <h1 className="text-[20px] font-bold text-neutral-900">{t('pending.title')}</h1>
      {doctorName && <p className="text-[14px] font-semibold text-neutral-800">{t('pending.doctor', { name: doctorName })}</p>}
      <p className="text-[14px] leading-6 text-neutral-600">{t('pending.body')}</p>
      {errorKey && <Notice>{t(`errors.${errorKey}`)}</Notice>}
      <button type="button" onClick={withdraw} disabled={busy} className={BTN_OUTLINE}>
        {busy ? t('pending.withdrawing') : t('pending.withdraw')}
      </button>
    </div>
  );
}
