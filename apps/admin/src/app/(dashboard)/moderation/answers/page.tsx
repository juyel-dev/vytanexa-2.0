import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { AnswersQueue, type QueueAnswer } from '@/components/moderation/AnswersQueue';
import { ANSWER_TABS, resolveAnswerTab } from '@/lib/answers-moderation';
import { requireReadCount, requireReadData } from '@/lib/admin-read';
import { ADMIN_PAGE_SIZE, clampAdminPage, getAdminPageRange, parseAdminPage } from '@/lib/admin-pagination';
import { AdminPagination } from '@/components/ui/AdminPagination';

export const dynamic = 'force-dynamic';

type SP = { status?: string | string[]; page?: string };

/**
 * Answers Moderation — ADMIN-PANEL-SPEC.md A03 unified pattern, answers
 * variant (`/moderation/answers`, #129). Approves/rejects a user's community
 * answer. Distinct from `/qa` (QaManager), where an admin publishes an
 * OFFICIAL answer on behalf of a verified doctor. answers_public_read RLS only
 * exposes status='approved', so nothing shows publicly until approved here.
 */
export default async function AnswersModerationPage({ searchParams }: { searchParams: SP }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();

  const tab = resolveAnswerTab(searchParams.status);

  const counts = { pending: 0, approved: 0, rejected: 0 };
  await Promise.all(
    ANSWER_TABS.map(async (s) => {
      const { count, error } = await supabase
        .from('answers')
        .select('id', { count: 'exact', head: true })
        .eq('status', s as never)
        .is('deleted_at', null);
      counts[s] = requireReadCount(count, error);
    })
  );

  const page = clampAdminPage(parseAdminPage(searchParams.page), counts[tab]);
  const range = getAdminPageRange(page);
  const answersRes = await supabase
    .from('answers')
    .select('id, body, author_name, status, created_at, question_id')
    .eq('status', tab as never)
    .is('deleted_at', null)
    .order('created_at', { ascending: tab === 'pending' })
    .order('id', { ascending: true })
    .range(range.from, range.to);
  const data = requireReadData(answersRes.data, answersRes.error);

  const rows = data as {
    id: string;
    body: string;
    author_name: string | null;
    status: string;
    created_at: string;
    question_id: string;
  }[];

  const questionIds = [...new Set(rows.map((r) => r.question_id))];
  const titleById = new Map<string, string>();
  if (questionIds.length > 0) {
    const qsRes = await supabase.from('questions').select('id, title').in('id', questionIds);
    const qs = requireReadData(qsRes.data, qsRes.error);
    for (const q of qs as { id: string; title: string }[]) titleById.set(q.id, q.title);
  }

  const answers: QueueAnswer[] = rows.map((r) => ({
    id: r.id,
    body: r.body,
    author_name: r.author_name,
    status: r.status,
    created_at: r.created_at,
    question_title: titleById.get(r.question_id) ?? null,
  }));

  return (
    <div className="flex flex-col gap-4">
      <AnswersQueue answers={answers} tab={tab} counts={counts} />
      <AdminPagination basePath="/moderation/answers" currentPage={page} totalItems={counts[tab]} pageSize={ADMIN_PAGE_SIZE} query={{ status: searchParams.status }} />
    </div>
  );
}
