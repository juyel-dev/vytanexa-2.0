'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useFormatter } from '@/lib/i18n-client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { PostingAs, SignInPrompt, WithViewer } from '@/components/identity/IdentityGate';

export type Review = {
  id: string;
  reviewer_name: string;
  rating: number;
  review_text: string;
  admin_reply: string | null;
  created_at: string;
};

/**
 * Reviews Tab — VYTANEXA-BLUEPRINT.md § S07 Tab 3, reused as-is for
 * S08 Tab 4 per the spec's own framing: "Identical mechanics to S07
 * Tab 3 ... scoped to `hospital_id` instead of `doctor_id`". Generic
 * over `entityType`/`entityId` rather than doctor-specific — moved
 * here from `doctor-profile/ReviewsTab.tsx` unchanged in behavior.
 *
 * Rating distribution bars computed client-side from the same
 * `reviews` prop (approved reviews only, fetched server-side by the
 * parent page) — no separate aggregate query needed since the
 * entity's `rating_avg`/`rating_count` already carry the DB-trigger-
 * maintained totals (DATABASE-SCHEMA.md § 4.1).
 */
export function ReviewsTab({
  entityType,
  entityId,
  entityName,
  reviews,
  ratingAvg,
  ratingCount,
}: {
  entityType: 'doctor' | 'hospital';
  entityId: string;
  entityName: string;
  reviews: Review[];
  ratingAvg: number;
  ratingCount: number;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const t = useT('reviews');
  const format = useFormatter();

  const distribution = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => r.rating === star).length,
  }));

  return (
    <div className="pb-20">
      <div className="px-4 py-5 text-center">
        <p className="text-[40px] font-bold text-neutral-900">{ratingAvg || '—'}</p>
        <div className="flex justify-center gap-0.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <Star
              key={i}
              className={`h-5 w-5 ${i <= Math.round(ratingAvg) ? 'fill-accent-500 text-accent-500' : 'text-neutral-200'}`}
            />
          ))}
        </div>
        <p className="text-[13px] text-neutral-500">{t('basedOnCount', { count: ratingCount })}</p>
      </div>

      {ratingCount > 0 && (
        <div className="px-4 pb-4">
          {distribution.map(({ star, count }) => (
            <div key={star} className="mb-1 flex items-center gap-2 text-[13px]">
              <span className="w-8 text-neutral-600">{star} ★</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100">
                <div
                  className="h-full bg-accent-500 transition-all"
                  style={{ width: `${ratingCount > 0 ? (count / ratingCount) * 100 : 0}%` }}
                />
              </div>
              <span className="w-6 text-right text-neutral-500">{count}</span>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-neutral-100 px-4 py-3">
        {reviews.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-neutral-400">
            {t('noReviews')}
          </p>
        ) : (
          reviews.map((r) => (
            <div key={r.id} className="mb-2.5 rounded-lg bg-neutral-50 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-700"
                  >
                    {(r.reviewer_name.trim()[0] ?? '?').toUpperCase()}
                  </span>
                  <p className="text-[14px] font-semibold text-neutral-900">{r.reviewer_name}</p>
                </div>
                <p className="text-[12px] text-neutral-400">
                  {format.dateTime(new Date(r.created_at))}
                </p>
              </div>
              <div className="mt-0.5 flex gap-0.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star
                    key={i}
                    className={`h-3.5 w-3.5 ${i <= r.rating ? 'fill-accent-500 text-accent-500' : 'text-neutral-200'}`}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-[14px] leading-relaxed text-neutral-700">{r.review_text}</p>
              {r.admin_reply && (
                <div className="mt-2 rounded-md bg-brand-50 p-2.5">
                  <p className="text-[12px] font-semibold text-brand-700">
                    💬 {t(`responseFrom.${entityType}`)}:
                  </p>
                  <p className="text-[13px] text-neutral-700">{r.admin_reply}</p>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Sticky (not fixed): sits at the end of the review list instead of
          floating over content + the global EmergencyFAB + the detail
          page's bottom action bar. Scrolls away naturally at list end. */}
      <div className="sticky bottom-[calc(72px+16px+env(safe-area-inset-bottom))] px-4 pb-2">
        <button
          onClick={() => setModalOpen(true)}
          className="h-11 w-full rounded-md border-2 border-life-600 bg-white text-[14px] font-semibold text-life-600 shadow-lg"
        >
          {t('writeYourReview')}
        </button>
      </div>

      <ReviewSubmissionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        entityType={entityType}
        entityId={entityId}
        entityName={entityName}
      />
    </div>
  );
}

function ReviewSubmissionModal({
  open,
  onClose,
  entityType,
  entityId,
  entityName,
}: {
  open: boolean;
  onClose: () => void;
  entityType: 'doctor' | 'hospital';
  entityId: string;
  entityName: string;
}) {
  const [rating, setRating] = useState(0);
  const [authLost, setAuthLost] = useState(false);
  const [text, setText] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const t = useT('reviews');

  const canSubmit = rating > 0 && text.trim().length >= 20;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    let res: Response;
    try {
      res = await fetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          entity_type: entityType,
          entity_id: entityId,
          rating,
          review_text: text,
          honeypot,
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
    fetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({
        event_type: 'review_submit',
        entity_type: entityType,
        entity_id: entityId,
        metadata: { rating },
      }),
    }).catch(() => {});
    setTimeout(() => {
      onClose();
      setSuccess(false);
      setRating(0);
      setText('');
    }, 1500);
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={t('modalTitle')}>
      {success ? (
        <p className="py-8 text-center text-[15px] font-semibold text-life-600">
          {t('thanksAfterApproval')}
        </p>
      ) : authLost ? (
        <SignInPrompt title={t('signInTitle')} hint={t('signInHint')} />
      ) : (
        <WithViewer signInTitle={t('signInTitle')} signInHint={t('signInHint')}>
          {(viewer) => (
        <>
          <PostingAs viewer={viewer} />
          <p className="mb-3 text-center text-[14px] text-neutral-700">{t('rateEntity', { name: entityName })}</p>
          <div className="mb-4 flex justify-center gap-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <button key={i} type="button" onClick={() => setRating(i)} aria-label={`${i} star`} aria-pressed={i === rating} className="p-0.5">
                <Star
                  className={`h-9 w-9 transition-transform active:scale-110 ${
                    i <= rating ? 'fill-accent-500 text-accent-500' : 'text-neutral-200'
                  }`}
                />
              </button>
            ))}
          </div>

          <label className="mb-1 block text-[13px] font-medium text-neutral-700">
            {t('yourExperience')}
          </label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 500))}
            rows={4}
            className="mb-1 w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[15px] focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
          />
          <p className="mb-3 text-right text-[12px] text-neutral-500">{t('charCount', { count: text.length })}</p>

          {/* Honeypot -- visually hidden, never seen by real users */}
          <input
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="absolute -left-[9999px]"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />

          {error && <p role="alert" className="mb-2 text-[13px] text-emergency-600">{error}</p>}

          <button
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
            className="h-12 w-full rounded-xl bg-brand-600 text-[15px] font-semibold text-white active:bg-brand-700 disabled:opacity-40"
          >
            {submitting ? t('submitting') : t('submit')}
          </button>
          <p className="mt-2 text-center text-[12px] text-neutral-500">
            {t('publishedAfterApproval')}
          </p>
        </>
          )}
        </WithViewer>
      )}
    </BottomSheet>
  );
}
