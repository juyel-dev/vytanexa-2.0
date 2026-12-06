import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/** One heading style for every home section: title (+ optional note) left, "See all" right. */
export function SectionHeader({ title, note, href, seeAll, className = 'px-4' }: { title: string; note?: string; href?: string; seeAll?: string; className?: string }) {
  return (
    <div className={`mb-3 flex items-end justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <h2 className="font-bengali-display text-[18px] font-bold leading-tight tracking-tight text-neutral-900">{title}</h2>
        {note && <p className="mt-0.5 text-[13px] text-neutral-500">{note}</p>}
      </div>
      {href && seeAll && (
        <Link href={href} className="-mr-1 inline-flex min-h-9 shrink-0 items-center gap-0.5 px-1 text-[13px] font-semibold text-brand-600 hover:text-brand-700">
          {seeAll}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
