/**
 * Skeleton for the articles list: mirrors the real layout (chip row,
 * featured card, 2-column grid of cards) so nothing jumps when data
 * arrives. `compact` renders only the grid cards, for the infinite-scroll
 * "loading more" row.
 */
function CardSkeleton({ featured }: { featured?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-card">
      <div className="aspect-[16/9] w-full bg-neutral-100" />
      <div className="p-2.5">
        <div className={`rounded bg-neutral-200 ${featured ? 'h-5' : 'h-3.5'} w-11/12`} />
        <div className={`mt-1.5 rounded bg-neutral-200 ${featured ? 'h-5' : 'h-3.5'} w-2/3`} />
        <div className="mt-2 h-3 w-1/2 rounded bg-neutral-100" />
      </div>
    </div>
  );
}

export function ArticleListSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden className="animate-pulse">
      {!compact && (
        <>
          <div className="flex gap-2 border-b border-neutral-100 px-4 py-2.5">
            <div className="h-11 w-14 rounded-full bg-neutral-100" />
            <div className="h-11 w-20 rounded-full bg-neutral-100" />
            <div className="h-11 w-24 rounded-full bg-neutral-100" />
          </div>
          <div className="px-4 pt-4">
            <CardSkeleton featured />
          </div>
        </>
      )}
      <div className={`grid grid-cols-2 gap-3 px-4 ${compact ? 'pt-2' : 'pt-3'}`}>
        <CardSkeleton />
        <CardSkeleton />
        {!compact && (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        )}
      </div>
    </div>
  );
}
