/**
 * Fail closed when an admin Server Component cannot read the data it needs.
 *
 * A successful empty result remains a valid empty state. Query failures and
 * unexpected null payloads are thrown so the dashboard route error boundary
 * can show its retry action instead of a misleading zero/empty state.
 */
const READ_FAILURE_MESSAGE = 'Admin data could not be loaded. Please try again.';

export function assertReadSucceeded(error: unknown): void {
  if (error !== null && error !== undefined) {
    // Do not expose PostgREST messages, SQL, table details, or other backend
    // diagnostics to the rendered UI.
    throw new Error(READ_FAILURE_MESSAGE);
  }
}

export function requireReadData<T>(data: T | null, error: unknown): T {
  assertReadSucceeded(error);
  if (data === null) throw new Error(READ_FAILURE_MESSAGE);
  return data;
}

export function requireReadCount(count: number | null, error: unknown): number {
  assertReadSucceeded(error);
  if (count === null) throw new Error(READ_FAILURE_MESSAGE);
  return count;
}

type PagedRead = { data: unknown; count: number | null; error: unknown; status?: number };

/** PostgREST answers 416 / PGRST103 when `range()` starts past the last row. */
export function isRangeNotSatisfiable(res: Pick<PagedRead, 'error' | 'status'>): boolean {
  if (res.status === 416) return true;
  const code = (res.error as { code?: unknown } | null | undefined)?.code;
  return code === 'PGRST103';
}

/**
 * Read one page. If the requested page is past the end (stale `?page=N`, or the
 * last row of the last page was just deleted) PostgREST fails with no count, so
 * re-read page 1 purely to obtain the exact total. The returned rows are empty
 * because the requested page really holds none; callers clamp the page next.
 * Any other error is returned untouched so `requireRead*` still fails closed.
 */
export async function readPageWithRangeFallback<R extends PagedRead>(
  fetchPage: (page: number) => PromiseLike<R>,
  page: number
): Promise<R> {
  const res = await fetchPage(page);
  if (page <= 1 || !isRangeNotSatisfiable(res)) return res;
  const first = await fetchPage(1);
  if (first.error) return first;
  return { ...first, data: [] };
}
