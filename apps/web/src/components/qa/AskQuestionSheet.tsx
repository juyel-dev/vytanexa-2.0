'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@vytanexa/i18n/client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useLocalizedField } from '@/lib/i18n-client';
import type { Json } from '@vytanexa/database';
import { PostingAs, SignInPrompt, WithViewer } from '@/components/identity/IdentityGate';

type Category = { id: string; slug: string; name_translations: Json };

/**
 * Ask a Question — VYTANEXA-BLUEPRINT.md § S14. Requires a signed-in account; the public name
 * comes from that account (shown as "Posting as …"), never typed. The anonymous checkbox
 * (important for sensitive health topics) swaps that preview to "Anonymous". Moderated before publish —
 * "প্রশ্নটি অনুমোদনের পর প্রকাশিত হবে" shown in the success state, not
 * an immediate redirect to the (not-yet-visible) question.
 */
export function AskQuestionSheet({
  open,
  onClose,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  categories: Category[];
}) {
  const t = useT('qa.ask');
  const tc = useT('common');
  const localize = useLocalizedField();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [authLost, setAuthLost] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const canSubmit = title.trim().length >= 10 && !!categoryId;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    // try/catch: a network error left `submitting` true forever (the
    // person could never retry) and a non-JSON error body threw.
    let res: Response;
    try {
      res = await fetch('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          title,
          body,
          category_id: categoryId,
          is_anonymous: isAnonymous,
        }),
      });
    } catch {
      setSubmitting(false);
      setError(t('submitFailed'));
      return;
    }
    setSubmitting(false);
    if (res.status === 401) {
      setAuthLost(true);
      return;
    }
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      setError(json?.error ?? t('submitFailed'));
      return;
    }
    setSuccess(true);
    router.refresh();
    setTimeout(() => {
      onClose();
      setSuccess(false);
      setTitle('');
      setBody('');
      setCategoryId('');
      setIsAnonymous(false);
    }, 1800);
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={t('sheetTitle')}>
      {success ? (
        <p className="py-8 text-center text-[15px] font-semibold text-life-600">
          {t('successMessage')}
        </p>
      ) : authLost ? (
        <SignInPrompt title={t('signInTitle')} hint={t('signInHint')} />
      ) : (
        <WithViewer signInTitle={t('signInTitle')} signInHint={t('signInHint')}>
          {(viewer) => (
        <>
          <PostingAs viewer={viewer} hidden={isAnonymous} />
          <label className="mb-1 block text-[13px] font-medium text-neutral-700">
            {t('titleLabel')}
          </label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder={t('titlePlaceholder')}
            className="mb-3 h-12 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-[15px] focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
          />

          <label className="mb-1 block text-[13px] font-medium text-neutral-700">{t('bodyLabel')}</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={3}
            className="mb-3 w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[15px] focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
          />

          <label className="mb-1 block text-[13px] font-medium text-neutral-700">{t('categoryLabel')}</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="mb-3 h-12 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-[15px] focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
          >
            <option value="">{tc('select')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {localize(c.name_translations)}
              </option>
            ))}
          </select>

          <label className="mb-4 flex min-h-[44px] items-center gap-2.5 text-[14px] text-neutral-700">
            <input
              className="h-5 w-5 accent-brand-600"
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
            />
            <span>{t('anonymousLabel')}</span>
          </label>

          {error && <p role="alert" className="mb-2 text-[13px] text-emergency-600">{error}</p>}

          <button
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
            className="h-12 w-full rounded-xl bg-brand-600 text-[15px] font-semibold text-white active:bg-brand-700 disabled:opacity-40"
          >
            {submitting ? t('submitting') : t('submit')}
          </button>
          <p className="mt-2 text-center text-[12px] text-neutral-500">
            {t('publishNotice')}
          </p>
        </>
          )}
        </WithViewer>
      )}
    </BottomSheet>
  );
}
