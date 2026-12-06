import Link from 'next/link';
import { buildAdminPageHref } from '@/lib/admin-pagination';

type QueryValue = string | string[] | undefined;

export function AdminPagination({
  basePath,
  currentPage,
  totalItems,
  pageSize,
  query = {},
}: {
  basePath: string;
  currentPage: number;
  totalItems: number;
  pageSize: number;
  query?: Record<string, QueryValue>;
}) {
  if (totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const firstItem = (currentPage - 1) * pageSize + 1;
  const lastItem = Math.min(currentPage * pageSize, totalItems);
  const hrefFor = (page: number) => buildAdminPageHref(basePath, page, query);

  const visiblePages = new Set<number>([1, totalPages]);
  for (let page = Math.max(1, currentPage - 1); page <= Math.min(totalPages, currentPage + 1); page++) {
    visiblePages.add(page);
  }
  const pages = [...visiblePages].sort((a, b) => a - b);

  return (
    <nav aria-label="তালিকার পৃষ্ঠা" className="flex flex-wrap items-center justify-between gap-3 border-t border-admin-border pt-3">
      <p className="text-admin-small text-neutral-500">
        দেখানো হচ্ছে {firstItem}–{lastItem} / {totalItems}
      </p>
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          {currentPage > 1 ? (
            <Link href={hrefFor(currentPage - 1)} aria-label="আগের পৃষ্ঠা" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-admin-border bg-white px-3 text-admin-body text-neutral-700 hover:bg-neutral-50">
              ←
            </Link>
          ) : (
            <span aria-disabled="true" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-admin-border bg-neutral-50 px-3 text-neutral-300">
              ←
            </span>
          )}
          {pages.map((page, index) => (
            <span key={page} className="contents">
              {index > 0 && pages[index - 1] !== undefined && page - pages[index - 1]! > 1 && <span className="px-1 text-neutral-400" aria-hidden>…</span>}
              {page === currentPage ? (
                <span aria-current="page" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-brand-600 px-3 text-admin-body font-semibold text-white">
                  {page}
                </span>
              ) : (
                <Link href={hrefFor(page)} aria-label={`পৃষ্ঠা ${page}`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-admin-border bg-white px-3 text-admin-body text-neutral-700 hover:bg-neutral-50">
                  {page}
                </Link>
              )}
            </span>
          ))}
          {currentPage < totalPages ? (
            <Link href={hrefFor(currentPage + 1)} aria-label="পরের পৃষ্ঠা" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-admin-border bg-white px-3 text-admin-body text-neutral-700 hover:bg-neutral-50">
              →
            </Link>
          ) : (
            <span aria-disabled="true" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-admin-border bg-neutral-50 px-3 text-neutral-300">
              →
            </span>
          )}
        </div>
      )}
    </nav>
  );
}
