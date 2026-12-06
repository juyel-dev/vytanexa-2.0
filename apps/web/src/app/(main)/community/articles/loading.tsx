import { ArticleListSkeleton } from '@/components/articles/ArticleListSkeleton';

/** Articles list route loading state (category switches re-run the server query). */
export default function Loading() {
  return <ArticleListSkeleton />;
}
