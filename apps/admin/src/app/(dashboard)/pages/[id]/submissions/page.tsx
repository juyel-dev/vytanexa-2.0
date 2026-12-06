import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { SubmissionsInbox, type InboxItem } from '@/components/custom-pages/SubmissionsInbox';
import {
  SUBMISSIONS_PER_PAGE,
  describeSubmission,
  parsePageNumber,
  resolveSubmissionFilter,
  totalPages,
} from '@/lib/page-submissions';

export const dynamic = 'force-dynamic';

type SP = { filter?: string | string[]; page?: string | string[] };

/**
 * Form-submission inbox for one custom page (#118): report-wrong-info, support and
 * list-your-practice forms store entries in `page_submissions` (public INSERT only, no public
 * read), so this page reads them with the service role. Newest first, paginated, filter
 * New / Handled / All. Field labels come from the page's `report_form` block.
 */
export default async function PageSubmissionsPage({ params, searchParams }: { params: { id: string }; searchParams: SP }) {
  await requireRole('admin');
  if (!z.string().uuid().safeParse(params.id).success) notFound();
  const supabase = createServiceRoleClient();

  const { data: page } = await supabase
    .from('custom_pages')
    .select('id, title, slug, blocks')
    .eq('id', params.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!page) notFound();
  const pageRow = page as { id: string; title: string; slug: string; blocks: unknown };

  const countOf = async (apply: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const { count } = await apply(base());
    return count ?? 0;
  };
  const base = () => supabase.from('page_submissions').select('id', { count: 'exact', head: true }).eq('page_id', params.id);
  const [all, unhandled] = await Promise.all([countOf((q) => q), countOf((q) => q.is('handled_at', null))]);
  const counts = { new: unhandled, handled: all - unhandled, all };

  const filter = resolveSubmissionFilter(searchParams.filter);
  const pages = totalPages(counts[filter]);
  const current = Math.min(parsePageNumber(searchParams.page), pages);

  let query = supabase
    .from('page_submissions')
    .select('id, block_index, submission_data, submitter_phone, created_at, handled_at, handled_by')
    .eq('page_id', params.id);
  if (filter === 'new') query = query.is('handled_at', null);
  if (filter === 'handled') query = query.not('handled_at', 'is', null);
  const { data: rows, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range((current - 1) * SUBMISSIONS_PER_PAGE, current * SUBMISSIONS_PER_PAGE - 1);

  if (error) {
    return (
      <div className="rounded-lg border border-emergency-200 bg-emergency-50 p-6 text-admin-body text-emergency-700">
        সাবমিশন লোড করা যায়নি: {error.message}
      </div>
    );
  }

  const list = (rows ?? []) as {
    id: string;
    block_index: number;
    submission_data: unknown;
    submitter_phone: string | null;
    created_at: string;
    handled_at: string | null;
    handled_by: string | null;
  }[];

  const adminIds = [...new Set(list.map((r) => r.handled_by).filter(Boolean) as string[])];
  const adminName = new Map<string, string>();
  if (adminIds.length > 0) {
    const { data: admins } = await supabase.from('admin_users').select('id, name').in('id', adminIds);
    for (const a of (admins ?? []) as { id: string; name: string | null }[]) adminName.set(a.id, a.name ?? '—');
  }

  const items: InboxItem[] = list.map((r) => ({
    id: r.id,
    block_index: r.block_index,
    created_at: r.created_at,
    submitter_phone: r.submitter_phone,
    handled_at: r.handled_at,
    handled_by_name: r.handled_by ? (adminName.get(r.handled_by) ?? null) : null,
    fields: describeSubmission(pageRow.blocks, r.block_index, r.submission_data),
  }));

  return (
    <SubmissionsInbox
      pageId={pageRow.id}
      pageTitle={pageRow.title}
      items={items}
      filter={filter}
      counts={counts}
      pageNo={current}
      pages={pages}
    />
  );
}
