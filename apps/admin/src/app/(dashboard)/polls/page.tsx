import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { PollsList } from '@/components/polls/PollsList';
import { readPageWithRangeFallback, requireReadCount, requireReadData } from '@/lib/admin-read';
import { ADMIN_PAGE_SIZE, clampAdminPage, getAdminPageRange, parseAdminPage } from '@/lib/admin-pagination';
import { AdminPagination } from '@/components/ui/AdminPagination';

export const dynamic = 'force-dynamic';

export default async function PollsPage({ searchParams }: { searchParams: { page?: string } }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();
  const fetchPolls = (page: number) => {
    const range = getAdminPageRange(page);
    return supabase.from('polls')
      .select('id, question, total_votes, expires_at, is_active, created_at, poll_options(id, option_text, vote_count, display_order)', { count: 'exact' })
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(range.from, range.to);
  };
  const requestedPage = parseAdminPage(searchParams.page);
  const firstPollsRes = await readPageWithRangeFallback(fetchPolls, requestedPage);
  const pollsCount = requireReadCount(firstPollsRes.count, firstPollsRes.error);
  const page = clampAdminPage(requestedPage, pollsCount);
  const pollsRes = page === requestedPage ? firstPollsRes : await fetchPolls(page);
  const polls = requireReadData(pollsRes.data, pollsRes.error);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-admin-h1 text-neutral-900">জরিপ</h1>
        <a href="/polls/new" className="h-10 inline-flex items-center rounded-lg bg-brand-600 px-4 text-admin-body font-semibold text-white hover:bg-brand-700">+ নতুন জরিপ</a>
      </div>
      <PollsList polls={polls as never} />
      <AdminPagination basePath="/polls" currentPage={page} totalItems={pollsCount} pageSize={ADMIN_PAGE_SIZE} />
    </div>
  );
}
