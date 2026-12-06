'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ChevronLeft, ChevronUp, Lock } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useViewer } from '@/components/identity/useViewer';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { AnonymousAvatar } from '@/components/shared/AnonymousAvatar';
import { useLocalizedField, formatRelativeTimeBn, useResolvedLocale } from '@/lib/i18n-client';
import { getDeviceId } from '@/lib/device-id';
import type { QuestionDetail } from '@/lib/queries/qa-detail';
import type { Json } from '@vytanexa/database';

type Answer = {
  id: string;
  body: string;
  author_name: string | null;
  created_at: string;
  doctor_id: string | null;
  doctors: {
    slug: string;
    name_translations: Json;
    photo_url: string | null;
    categories: { name_translations: Json } | null;
  } | null;
};

const UPVOTED_KEY = 'vytanexa_qa_upvoted';

function readUpvoted(): string[] {
  try {
    const raw = localStorage.getItem(UPVOTED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUpvoted(id: string, upvoted: boolean) {
  try {
    const ids = new Set(readUpvoted());
    if (upvoted) ids.add(id);
    else ids.delete(id);
    localStorage.setItem(UPVOTED_KEY, JSON.stringify([...ids].slice(-500)));
  } catch {
    // storage unavailable (private mode) — the server is still the truth
  }
}

/**
 * Question Detail — VYTANEXA-BLUEPRINT.md § S14 "Question Detail":
 * "Question body → answer list (doctor answers pinned top with ✅
 * Verified Doctor badge + doctor's specialty + link to their profile;
 * community answers below, chronological) → 'উত্তর দিন' input at
 * bottom."
 *
 * The answer form is NOT sign-in-gated here — see `/api/answers`'s own
 * comment for why (no real auth system exists yet to gate behind;
 * that's S22 scope). This stays a guest-submittable, moderated form
 * in the meantime, which is what the RLS policy actually allows today.
 */
export function QuestionDetailClient({
  question,
  doctorAnswers,
  communityAnswers,
}: {
  question: QuestionDetail;
  doctorAnswers: Answer[];
  communityAnswers: Answer[];
}) {
  const t = useT('qa');
  const tc = useT('common');
  const localize = useLocalizedField();
  const locale = useResolvedLocale();
  const [upvoted, setUpvoted] = useState(false);
  const [voting, setVoting] = useState(false);
  const [upvoteCount, setUpvoteCount] = useState(question.upvote_count);
  const [answerBody, setAnswerBody] = useState('');
  const [authLost, setAuthLost] = useState(false);
  const viewer = useViewer();
  const pathname = usePathname();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // The upvote toggle lives on the server, but `upvoted` started as `false`
  // on every page load — so someone who had already voted and tapped again
  // to "upvote" silently REMOVED their vote. Remember this device's votes.
  useEffect(() => {
    setUpvoted(readUpvoted().includes(question.id));
  }, [question.id]);

  useEffect(() => {
    fetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({
        event_type: 'question_view',
        entity_type: 'question',
        entity_id: question.id,
      }),
    }).catch(() => {});
  }, [question.id]);

  const handleUpvote = async () => {
    if (voting) return; // double-tap would toggle the vote on then off
    setVoting(true);
    const wasUpvoted = upvoted;
    // Optimistic UI, matching S15's polls: "reveals + animates
    // immediately after voting, then reconciled with server count."
    setUpvoted(!wasUpvoted);
    setUpvoteCount((c) => (wasUpvoted ? c - 1 : c + 1));
    try {
      const res = await fetch(`/api/questions/${question.id}/upvote`, {
        method: 'POST',
        body: JSON.stringify({ voterKey: getDeviceId() }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const json = await res.json();
      // The server is the truth (our local memory can be stale, e.g. the
      // vote was cast in another tab) — reconcile state and count to it.
      const nowUpvoted = Boolean(json.upvoted);
      if (nowUpvoted !== !wasUpvoted) {
        setUpvoted(nowUpvoted);
        setUpvoteCount((c) => c + (nowUpvoted ? 1 : -1) - (wasUpvoted ? -1 : 1));
      }
      writeUpvoted(question.id, nowUpvoted);
      if (nowUpvoted) {
        fetch('/api/analytics', {
          method: 'POST',
          body: JSON.stringify({
            event_type: 'question_upvote',
            entity_type: 'question',
            entity_id: question.id,
          }),
        }).catch(() => {});
      }
    } catch {
      // revert on failure (HTTP error OR network error — the latter used
      // to be an unhandled rejection that left the UI out of sync)
      setUpvoted(wasUpvoted);
      setUpvoteCount((c) => (wasUpvoted ? c + 1 : c - 1));
    } finally {
      setVoting(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (answerBody.trim().length < 5) return;
    setSubmitting(true);
    setError(null);
    // try/catch: a network error left `submitting` true forever (button
    // stuck on "...") and a non-JSON error body threw on `res.json()`.
    let res: Response;
    try {
      res = await fetch('/api/answers', {
        method: 'POST',
        body: JSON.stringify({
          question_id: question.id,
          body: answerBody,
        }),
      });
    } catch {
      setSubmitting(false);
      setError(t('answerSubmitFailed'));
      return;
    }
    setSubmitting(false);
    if (res.status === 401) {
      setAuthLost(true);
      return;
    }
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      setError(json?.error ?? t('answerSubmitFailed'));
      return;
    }
    fetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({
        event_type: 'answer_submit',
        entity_type: 'question',
        entity_id: question.id,
      }),
    }).catch(() => {});
    setSuccess(true);
    setAnswerBody('');
  };

  const displayName = question.is_anonymous
    ? t('anonymousUser')
    : (question.author_name ?? t('anonymousUser'));

  return (
    <div className="pb-28">
      <div className="sticky top-0 z-topbar flex h-topbar items-center border-b border-neutral-100 bg-white px-2">
        <Link
          href="/community/qa"
          className="flex h-11 w-11 items-center justify-center text-neutral-700"
          aria-label={tc('goBack')}
        >
          <ChevronLeft className="h-6 w-6" />
        </Link>
      </div>

      <div className="px-4 py-4">
        <h1 className="text-[18px] font-bold leading-snug text-neutral-900">{question.title}</h1>
        {question.body && (
          <p className="mt-2 text-[14px] leading-relaxed text-neutral-700">{question.body}</p>
        )}
        <p className="mt-2 text-[12px] text-neutral-500">
          {displayName} · {formatRelativeTimeBn(question.created_at, locale)}
          {question.categories && ` · 🏷️ ${localize(question.categories.name_translations)}`}
        </p>

        <button
          onClick={handleUpvote}
          aria-pressed={upvoted}
          disabled={voting}
          className={`mt-3 flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold ${
            upvoted
              ? 'border-brand-600 bg-brand-50 text-brand-700'
              : 'border-neutral-200 text-neutral-700'
          }`}
        >
          <ChevronUp className="h-4 w-4" /> {t('agreeCount', { count: upvoteCount })}
        </button>
      </div>

      <div className="border-t border-neutral-100 px-4 py-4">
        {doctorAnswers.length === 0 && communityAnswers.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-neutral-400">
            {t('noAnswersYet')}
          </p>
        ) : (
          <>
            {doctorAnswers.map((a) => (
              <div key={a.id} className="mb-3 rounded-lg border border-life-100 bg-life-50 p-3.5">
                <div className="flex items-center gap-2">
                  {a.doctors?.photo_url && (
                    <Image
                      src={a.doctors.photo_url}
                      alt=""
                      width={32}
                      height={32}
                      className="rounded-full object-cover"
                    />
                  )}
                  <div>
                    {a.doctors && (
                      <Link
                        href={`/doctors/${a.doctors.slug}`}
                        className="text-[13px] font-semibold text-life-700"
                      >
                        ✅ {localize(a.doctors.name_translations)}
                      </Link>
                    )}
                    {a.doctors?.categories && (
                      <p className="text-[11px] text-neutral-500">
                        {localize(a.doctors.categories.name_translations)}
                      </p>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-[14px] leading-relaxed text-neutral-800">{a.body}</p>
                <p className="mt-1 text-[11px] text-neutral-400">
                  {formatRelativeTimeBn(a.created_at, locale)}
                </p>
              </div>
            ))}
            {communityAnswers.map((a) => (
              <div key={a.id} className="mb-2.5 rounded-lg bg-neutral-50 p-3.5">
                {/* Initial-letter avatar only: public answers never expose a user's profile photo (#146). */}
                <div className="flex items-center gap-2">
                  {a.author_name ? (
                    <UserAvatar name={a.author_name} className="h-8 w-8 text-[13px]" />
                  ) : (
                    <AnonymousAvatar className="h-8 w-8" />
                  )}
                  <p className="min-w-0 break-words text-[13px] font-semibold text-neutral-800">
                    {a.author_name ?? t('anonymousUser')}
                  </p>
                </div>
                <p className="mt-2 text-[14px] leading-relaxed text-neutral-700">{a.body}</p>
                <p className="mt-1 text-[11px] text-neutral-400">
                  {formatRelativeTimeBn(a.created_at, locale)}
                </p>
              </div>
            ))}
          </>
        )}
      </div>

      <div data-install-bottom-surface className="fixed bottom-0 left-1/2 z-navbar w-full max-w-[480px] -translate-x-1/2 border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {success ? (
          <p className="text-center text-[13px] font-semibold text-life-600">
            {t('answerPublishedAfterApproval')}
          </p>
        ) : viewer.state === 'guest' || authLost ? (
          <Link
            href={`/auth/login?returnUrl=${encodeURIComponent(pathname)}`}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-600 text-[14px] font-semibold text-white active:bg-brand-700"
          >
            <Lock className="h-4 w-4" aria-hidden /> {t('signInToAnswer')}
          </Link>
        ) : (
          <>
            <div className="flex gap-2">
              <input
                value={answerBody}
                onChange={(e) => setAnswerBody(e.target.value)}
                maxLength={2000}
                placeholder={t('answerPlaceholder')}
                className="h-11 flex-1 rounded-full border border-neutral-200 px-4 text-[14px]"
              />
              <button
                onClick={handleSubmitAnswer}
                disabled={submitting || answerBody.trim().length < 5}
                className="rounded-full bg-brand-600 px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {submitting ? '...' : t('send')}
              </button>
            </div>
            {error && <p className="mt-1 text-[12px] text-emergency-600">{error}</p>}
          </>
        )}
      </div>
    </div>
  );
}
