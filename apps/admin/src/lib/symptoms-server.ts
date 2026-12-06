import 'server-only';
import type { createServiceRoleClient } from '@/lib/supabase/service-role';

type Supabase = ReturnType<typeof createServiceRoleClient>;

/** true when every id is an existing, non-deleted category. */
export async function categoriesExist(supabase: Supabase, ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const { data, error } = await supabase.from('categories').select('id').in('id', ids).is('deleted_at', null);
  return !error && (data?.length ?? 0) === ids.length;
}

/**
 * Make `symptom_categories` for one symptom equal to `orderedIds` (position = display_order).
 *
 * PostgREST has no multi-statement transaction, so the order matters: upsert the wanted
 * links first, then delete the unwanted ones. A failure in between leaves an extra link,
 * never a lost one. Returns an error message or null. `orderedIds` must already be
 * validated uuids (the zod schema guarantees it), which is what makes the `in (...)`
 * filter string safe.
 */
export async function syncCategoryLinks(supabase: Supabase, symptomId: string, orderedIds: string[]): Promise<string | null> {
  if (orderedIds.length > 0) {
    const rows = orderedIds.map((category_id, i) => ({ symptom_id: symptomId, category_id, display_order: i }));
    const { error } = await supabase.from('symptom_categories').upsert(rows, { onConflict: 'symptom_id,category_id' });
    if (error) return error.message;
  }
  let del = supabase.from('symptom_categories').delete().eq('symptom_id', symptomId);
  if (orderedIds.length > 0) del = del.not('category_id', 'in', `(${orderedIds.join(',')})`);
  const { error } = await del;
  return error ? error.message : null;
}

/** Current links of one symptom, in display order. */
export async function getCategoryLinkIds(supabase: Supabase, symptomId: string): Promise<string[]> {
  const { data } = await supabase
    .from('symptom_categories')
    .select('category_id, display_order')
    .eq('symptom_id', symptomId)
    .order('display_order', { ascending: true });
  return ((data ?? []) as { category_id: string }[]).map((r) => r.category_id);
}
