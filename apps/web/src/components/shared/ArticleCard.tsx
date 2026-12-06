'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useT } from '@vytanexa/i18n/client';
import { useLocalizedField, formatRelativeTimeBn, useResolvedLocale } from '@/lib/i18n-client';
import type { Json } from '@vytanexa/database';

export type ArticleCardData = {
  id: string;
  slug: string;
  title_translations: Json;
  cover_image_url: string | null;
  category: string | null;
  read_time_minutes: number | null;
  author_name?: string | null;
  published_at?: string | null;
};

/**
 * Article Card — VYTANEXA-BLUEPRINT.md § S13, extracted from
 * `articles/ArticleListClient.tsx` so VYTANEXA-BLUEPRINT.md § S19's
 * `magazine_grid` block can reuse the identical card rather than a
 * near-duplicate — matches the `DoctorCard`/`HospitalCard` sharing
 * pattern already established for S06/S08. `author_name`/
 * `published_at` are optional since S19's grid block query doesn't
 * fetch them (a curated content grid, not a chronological feed) —
 * `ArticleMeta` already degrades gracefully when fields are absent.
 */
export function ArticleCard({ article }: { article: ArticleCardData }) {
  const localize = useLocalizedField();
  const title = localize(article.title_translations);

  return (
    <Link
      href={`/community/articles/${article.slug}`}
      className="block min-w-0 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-card active:bg-neutral-50"
    >
      {/* Fixed aspect ratio so the image never shifts the layout while loading. */}
      <div className="relative aspect-[16/9] w-full bg-neutral-100">
        {article.cover_image_url && (
          <Image
            src={article.cover_image_url}
            alt=""
            fill
            sizes="50vw"
            className="object-cover"
          />
        )}
        {article.category && (
          <span className="absolute left-1.5 top-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
            {article.category}
          </span>
        )}
      </div>
      <div className="p-2.5">
        {/* Two-line clamp; min-height keeps cards in a row the same height. */}
        <h3 className="line-clamp-2 min-h-[2.5rem] break-words text-[13px] font-semibold leading-5 text-neutral-900">
          {title}
        </h3>
        <ArticleMeta article={article} compact />
      </div>
    </Link>
  );
}

export function ArticleMeta({
  article,
  compact,
}: {
  article: ArticleCardData;
  compact?: boolean;
}) {
  const t = useT('articles');
  const locale = useResolvedLocale();
  const bits = [
    article.author_name,
    article.read_time_minutes ? t('readTime', { minutes: article.read_time_minutes }) : null,
    article.published_at ? formatRelativeTimeBn(article.published_at, locale) : null,
  ].filter(Boolean);

  if (bits.length === 0) return null;

  return (
    <p className={`mt-1 break-words text-neutral-500 ${compact ? 'text-[11px]' : 'text-[12px]'}`}>
      {bits.join('  ·  ')}
    </p>
  );
}
