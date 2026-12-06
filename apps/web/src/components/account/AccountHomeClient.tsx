'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Heart, ClipboardList, HelpCircle, Star, ChevronRight, Pencil, LogOut, Trash2 } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useResolvedLocale } from '@/lib/i18n-client';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { BTN_OUTLINE, FIELD, Notice } from '@/components/auth/ui';

/**
 * Account Home Client — VYTANEXA-BLUEPRINT.md § S17 "Account Home".
 * Delete confirmation requires typing "মুছুন" per spec ("type মুছুন
 * to confirm, or simple double-confirm dialog" — chose the typed
 * confirmation, a stronger friction-match for a destructive,
 * irreversible action than a second tap would be).
 */
export function AccountHomeClient({
  name,
  avatarUrl,
  email,
  phone,
  counts,
}: {
  name: string | null;
  avatarUrl: string | null;
  email: string | null;
  phone: string | null;
  counts: { favorites: number; history: number; questions: number; reviews: number };
}) {
  const t = useT('account');
  const tc = useT('common');
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmWord = t('deleteConfirmWord');
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  const closeDelete = () => {
    setDeleteOpen(false);
    setConfirmText('');
    setError(null);
  };

  useEffect(() => {
    if (!deleteOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDelete();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [deleteOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      const res = await fetch('/api/auth/signout', { method: 'POST' });
      if (!res.ok) throw new Error('signout');
      router.replace('/');
      router.refresh();
    } catch {
      setSignOutFailed(true);
      setSigningOut(false);
    }
  };

  const handleDelete = async () => {
    if (confirmText !== confirmWord) return;
    setDeleting(true);
    setError(null);
    // try/catch: a network error left `deleting` true forever (the person
    // could neither retry nor close the dialog's confirm button).
    try {
      const res = await fetch('/api/account/delete', { method: 'POST' });
      if (!res.ok) throw new Error(`status ${res.status}`);
    } catch {
      setDeleting(false);
      setError(t('deleteAccountFailed'));
      return;
    }
    setDeleting(false);
    router.replace('/');
    router.refresh();
  };

  return (
    <div className="pb-10">
      <section className="flex items-center gap-4 px-4 pb-5 pt-6">
        <UserAvatar src={avatarUrl} name={name} className="h-16 w-16 text-[26px] shadow-brand" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[20px] font-bold leading-tight tracking-tight text-neutral-900">
            {name ?? t('defaultUserName')}
          </h2>
          {(phone ?? email) && <p className="mt-0.5 truncate text-[14px] text-neutral-500">{phone ?? email}</p>}
          <Link
            href="/account/profile"
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-neutral-200 px-3 text-[13px] font-semibold text-brand-600 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden /> {t('editProfile')}
          </Link>
        </div>
      </section>

      <nav aria-label={t('pageTitle')} className="mx-4 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-card">
        <AccountRow href="/account/favorites" icon={Heart} label={t('rows.favorites')} count={counts.favorites} />
        <AccountRow href="/account/history" icon={ClipboardList} label={t('rows.appointmentHistory')} count={counts.history} />
        <AccountRow href="/account/qa" icon={HelpCircle} label={t('rows.myQa')} count={counts.questions} />
        <AccountRow href="/account/reviews" icon={Star} label={t('rows.myReviews')} count={counts.reviews} />
      </nav>

      <div className="mx-4 mt-6 flex flex-col gap-3">
        <button type="button" onClick={handleSignOut} disabled={signingOut} className={BTN_OUTLINE}>
          <LogOut className="h-[18px] w-[18px] text-neutral-500" aria-hidden />
          {tc('signOut')}
        </button>
        {signOutFailed && <Notice>{tc('error')}</Notice>}
        <button
          id="delete-account"
          type="button"
          onClick={() => setDeleteOpen(true)}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 text-[13px] font-medium text-neutral-500 transition-colors hover:text-emergency-600"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          {t('deleteAccount')}
        </button>
      </div>

      {deleteOpen && (
        <div className="fixed inset-0 z-modal flex items-end justify-center bg-neutral-950/50" onClick={closeDelete}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] rounded-t-3xl bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-6"
          >
            <h3 id="delete-title" className="text-[17px] font-bold text-emergency-600">{t('deleteConfirmTitle')}</h3>
            <p className="mt-2 text-[14px] leading-6 text-neutral-600">
              {t.rich('deleteConfirmBody', {
                word: confirmWord,
                b: (chunks) => <strong className="text-neutral-900">{chunks}</strong>,
              })}
            </p>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={confirmWord}
              aria-label={confirmWord}
              autoFocus
              className={`${FIELD} mt-4 text-center`}
            />
            {error && <div className="mt-3"><Notice>{error}</Notice></div>}
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={closeDelete} className={BTN_OUTLINE}>
                {tc('cancel')}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={confirmText !== confirmWord || deleting}
                className="flex h-12 w-full items-center justify-center rounded-lg bg-emergency-600 text-[15px] font-semibold text-white transition hover:bg-emergency-600/90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emergency-600 focus-visible:ring-offset-2"
              >
                {deleting ? '…' : t('deleteConfirmButton')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AccountRow({
  href,
  icon: Icon,
  label,
  count,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count: number;
}) {
  // Locale-aware digits (Bengali digits on bn, Latin on en/hi).
  const locale = useResolvedLocale();
  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  return (
    <Link
      href={href}
      className="flex min-h-[56px] items-center gap-3 border-b border-neutral-100 px-4 transition-colors last:border-b-0 hover:bg-neutral-50 active:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="flex-1 text-[15px] font-medium text-neutral-800">{label}</span>
      <span className="min-w-6 rounded-full bg-neutral-100 px-2 py-0.5 text-center text-[12px] font-semibold tabular-nums text-neutral-600">
        {nf.format(count)}
      </span>
      <ChevronRight className="h-4 w-4 text-neutral-300" aria-hidden />
    </Link>
  );
}
