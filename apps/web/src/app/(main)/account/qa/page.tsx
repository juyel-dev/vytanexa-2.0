import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { MessageCircle, MessageCircleQuestion, WifiOff } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { TopBarSection } from '@/components/layout/TopBar';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getMyAnswers, getMyQuestions, type MyAnswerRow } from '@/lib/queries/account';
import { answerDiscussionHref, parseMyQaTab } from '@/lib/my-qa';
import { formatRelativeTimeBn, getResolvedLocale } from '@/lib/i18n';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('account');
  return { title: `${t('rows.myQa')} | Vytanexa` };
}

type Questions = Awaited<ReturnType<typeof getMyQuestions>>;
type Translate = Awaited<ReturnType<typeof getT<'account'>>>;

const STATUS_BADGE: Record<string, string> = {
  approved: 'bg-life-50 text-life-700',
  rejected: 'bg-emergency-50 text-emergency-700',
};

function StatusBadge({ status, t }: { status: string; t: Translate }) {
  const path = `status.moderation.${status}` as Parameters<typeof t>[0];
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${STATUS_BADGE[status] ?? 'bg-amber-50 text-amber-700'}`}
    >
      {t.has(path) ? t(path) : status}
    </span>
  );
}

function TabLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`inline-flex min-h-[44px] items-center rounded-full px-4 text-[14px] font-semibold ${
        active ? 'bg-brand-600 text-white' : 'bg-neutral-100 text-neutral-700 active:bg-neutral-200'
      }`}
    >
      {label}
    </Link>
  );
}

/**
 * My Q&A — VYTANEXA-BLUEPRINT.md § S17 "আমার প্রশ্ন ও উত্তর", with two views
 * (issue #148): `?tab=questions` (default) and `?tab=answers`. Both read
 * through RPCs scoped by auth.uid() in the database, so the author also sees
 * pending and rejected submissions with their moderation status. Only the
 * active view is fetched; a failed fetch renders an error state with a retry
 * link instead of looking like an empty list.
 */
export default async function MyQaPage({
  searchParams,
}: {
  searchParams: { tab?: string | string[] };
}) {
  const supabase = createClient();
  const currentUser = await getCurrentUser(supabase);
  if (!currentUser) redirect('/auth/login?returnUrl=/account/qa');

  const tab = parseMyQaTab(searchParams.tab);
  const t = await getT('account');
  const tQa = await getT('qa');
  const tCommon = await getT('common');

  let questions: Questions = [];
  let answers: MyAnswerRow[] = [];
  let failed = false;
  try {
    if (tab === 'answers') answers = await getMyAnswers(supabase);
    else questions = await getMyQuestions(supabase);
  } catch (error) {
    console.error(error);
    failed = true;
  }

  const locale = getResolvedLocale();
  const selfHref = tab === 'answers' ? '/account/qa?tab=answers' : '/account/qa';
  const browseAction = (label: string) => (
    <Link
      href="/community/qa"
      className="inline-flex h-11 items-center rounded-full bg-brand-600 px-5 text-[14px] font-semibold text-white"
    >
      {label}
    </Link>
  );

  let body: React.ReactNode;
  if (failed) {
    body = (
      <EmptyState
        icon={WifiOff}
        title={tCommon('error')}
        action={
          <Link
            href={selfHref}
            className="inline-flex h-11 items-center rounded-full bg-brand-600 px-6 text-[14px] font-semibold text-white"
          >
            {tCommon('retry')}
          </Link>
        }
      />
    );
  } else if (tab === 'answers') {
    body =
      answers.length === 0 ? (
        <EmptyState icon={MessageCircle} title={t('myQa.noAnswersYet')} action={browseAction(t('myQa.browseQuestions'))} />
      ) : (
        answers.map((a) => {
          const href = answerDiscussionHref(a.question_id);
          return (
            <div key={a.id} className="mb-2.5 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
              <p className="text-[12px] text-neutral-500">{t('myQa.answerTo')}</p>
              {href ? (
                <Link
                  href={href}
                  className="flex min-h-[44px] items-center break-words text-[15px] font-semibold text-neutral-900"
                >
                  {a.question_title}
                </Link>
              ) : (
                <p className="mt-1 text-[14px] italic text-neutral-500">{t('myQa.questionUnavailable')}</p>
              )}
              <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-[14px] text-neutral-700">{a.body}</p>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-neutral-500">
                <StatusBadge status={a.status} t={t} />
                <span>{formatRelativeTimeBn(a.created_at, locale)}</span>
              </p>
            </div>
          );
        })
      );
  } else {
    body =
      questions.length === 0 ? (
        <EmptyState icon={MessageCircleQuestion} title={t('myQa.noQuestionsYet')} action={browseAction(tQa('askQuestion'))} />
      ) : (
        questions.map((q) => (
          <div key={q.id} className="mb-2.5 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
            {q.status === 'approved' ? (
              <Link
                href={`/community/qa/${q.id}`}
                className="flex min-h-[44px] items-center break-words text-[15px] font-semibold text-neutral-900"
              >
                {q.title}
              </Link>
            ) : (
              <p className="break-words text-[15px] font-semibold text-neutral-900">{q.title}</p>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-neutral-500">
              <StatusBadge status={q.status} t={t} />
              {q.status === 'approved' && (
                <>
                  <span>💬 {tQa('answersCount', { count: q.answer_count })}</span>
                  <span>⬆ {q.upvote_count}</span>
                </>
              )}
              <span>{formatRelativeTimeBn(q.created_at, locale)}</span>
            </p>
          </div>
        ))
      );
  }

  return (
    <>
      <TopBarSection title={t('rows.myQa')} backHref="/account" />
      <div className="px-4 py-4">
        <nav aria-label={t('rows.myQa')} className="mb-3 flex gap-2">
          <TabLink href="/account/qa" active={tab === 'questions'} label={t('myQa.tabQuestions')} />
          <TabLink href="/account/qa?tab=answers" active={tab === 'answers'} label={t('myQa.tabAnswers')} />
        </nav>
        {body}
      </div>
    </>
  );
}
