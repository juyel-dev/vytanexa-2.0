'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Eye, MapPin } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { Notice } from '@/components/auth/ui';
import { COMPLETENESS_KEYS } from '@/lib/doctor-portal';

type Props = {
  name: string;
  slug: string;
  status: 'pending' | 'verified' | 'rejected' | 'suspended';
  hidden: boolean;
  registrationUnverified: boolean;
  views: number;
  chambers: number;
  percent: number;
  missing: string[];
};

const STATUS_STYLE: Record<string, string> = {
  verified: 'bg-life-50 text-life-700',
  pending: 'bg-amber-50 text-amber-700',
  rejected: 'bg-emergency-50 text-emergency-700',
  suspended: 'bg-neutral-100 text-neutral-700',
};

export function DashboardHome({ name, slug, status, hidden, registrationUnverified, views, chambers, percent, missing }: Props) {
  const t = useT('doctorPortal');
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const setHidden = async (next: boolean) => {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().rpc('doctor_set_hidden', { p_hidden: next });
    setBusy(false);
    if (error) {
      setFailed(true);
      return;
    }
    setConfirming(false);
    router.refresh();
  };

  const publicVisible = status === 'verified' && !hidden;

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-4">
      <div>
        <h1 className="text-[20px] font-bold text-neutral-900">{t('home.greeting', { name })}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <span className={`rounded-full px-3 py-1 text-[12px] font-semibold ${STATUS_STYLE[status] ?? STATUS_STYLE.pending}`}>
            {status === 'verified' && registrationUnverified ? t('home.status.registrationReview') : t(`home.status.${status}`)}
          </span>
          {hidden && (
            <span className="rounded-full bg-neutral-100 px-3 py-1 text-[12px] font-semibold text-neutral-700">
              {t('home.status.hidden')}
            </span>
          )}
        </div>
      </div>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <p className="text-[14px] font-semibold text-neutral-900">{t('home.completeness', { percent })}</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${percent}%` }} />
        </div>
        {missing.length > 0 && (
          <div className="mt-3">
            <p className="text-[13px] font-semibold text-neutral-700">{t('home.missingTitle')}</p>
            <ul className="mt-1 list-disc pl-5 text-[13px] text-neutral-600">
              {COMPLETENESS_KEYS.filter((k) => missing.includes(k)).map((k) => (
                <li key={k}>{t(`home.missing.${k}`)}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-neutral-200 bg-white p-4">
          <Eye className="h-5 w-5 text-brand-600" aria-hidden />
          <p className="mt-2 text-[22px] font-bold text-neutral-900">{views}</p>
          <p className="text-[12px] text-neutral-500">{t('home.views')}</p>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4">
          <MapPin className="h-5 w-5 text-brand-600" aria-hidden />
          <p className="mt-2 text-[22px] font-bold text-neutral-900">{chambers}</p>
          <p className="text-[12px] text-neutral-500">{t('home.chambers')}</p>
        </div>
      </section>

      {publicVisible && (
        <Link
          href={`/doctors/${slug}`}
          className="flex h-12 items-center justify-center rounded-lg border border-neutral-200 bg-white text-[15px] font-semibold text-neutral-800 active:bg-neutral-50"
        >
          {t('home.viewPublic')}
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Link href="/doctor/profile" className="flex h-12 items-center justify-center rounded-lg bg-brand-600 text-[15px] font-semibold text-white active:scale-[0.99]">
          {t('home.editProfile')}
        </Link>
        <Link href="/doctor/chambers" className="flex h-12 items-center justify-center rounded-lg bg-brand-600 text-[15px] font-semibold text-white active:scale-[0.99]">
          {t('home.manageChambers')}
        </Link>
      </div>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <p className="text-[14px] font-semibold text-neutral-900">{t('home.visibility.title')}</p>
        <p className="mt-1 text-[13px] text-neutral-600">{hidden ? t('home.visibility.hiddenBody') : t('home.visibility.visibleBody')}</p>
        {failed && (
          <div className="mt-3">
            <Notice>{t('home.visibility.failed')}</Notice>
          </div>
        )}
        {hidden ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setHidden(false)}
            className="mt-3 flex h-12 w-full items-center justify-center rounded-lg bg-brand-600 text-[15px] font-semibold text-white disabled:opacity-40"
          >
            {t('home.visibility.show')}
          </button>
        ) : confirming ? (
          <div className="mt-3 rounded-xl bg-neutral-50 p-3">
            <p className="text-[14px] font-semibold text-neutral-900">{t('home.visibility.hideConfirmTitle')}</p>
            <p className="mt-1 text-[13px] text-neutral-600">{t('home.visibility.hideConfirmBody')}</p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setHidden(true)}
                className="h-11 flex-1 rounded-lg bg-emergency-600 text-[14px] font-semibold text-white disabled:opacity-40"
              >
                {t('home.visibility.confirmHide')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="h-11 flex-1 rounded-lg border border-neutral-300 bg-white text-[14px] font-semibold text-neutral-800"
              >
                {t('home.visibility.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-3 flex h-12 w-full items-center justify-center rounded-lg border border-neutral-300 bg-white text-[15px] font-semibold text-neutral-800 active:bg-neutral-50"
          >
            {t('home.visibility.hide')}
          </button>
        )}
      </section>
    </div>
  );
}
