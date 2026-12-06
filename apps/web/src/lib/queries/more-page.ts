import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';

/**
 * Slugs of pages that already have a fixed entry in the app or a reserved
 * Information & Support slot. They are fetched separately so the More menu
 * never renders a second, generic copy of the same destination.
 */
export const BUILT_IN_PAGE_SLUGS = [
  'support',
  'terms',
  'privacy',
  'report-wrong-info',
  'list-your-practice',
] as const;

export const INFORMATION_SUPPORT_PAGE_GROUPS = {
  about: ['about-vytanexa', 'about'],
  help: ['support', 'faq', 'user-guide'],
  legal: ['terms', 'privacy', 'license', 'copyright-notice'],
  updates: ['whats-new', 'changelog'],
} as const;

export type InformationSupportGroup = keyof typeof INFORMATION_SUPPORT_PAGE_GROUPS;

export const INFORMATION_SUPPORT_PAGE_SLUGS = Object.values(INFORMATION_SUPPORT_PAGE_GROUPS).flat();

const RESERVED_MENU_PAGE_SLUGS = [...BUILT_IN_PAGE_SLUGS, ...INFORMATION_SUPPORT_PAGE_SLUGS];

/** Returns the reserved Information & Support group for a known page slug. */
export function getInformationSupportGroup(slug: string): InformationSupportGroup | null {
  const normalized = slug.trim().toLowerCase();
  for (const [group, slugs] of Object.entries(INFORMATION_SUPPORT_PAGE_GROUPS)) {
    if ((slugs as readonly string[]).includes(normalized)) return group as InformationSupportGroup;
  }
  return null;
}

/** Drops pages with a dedicated destination/slot; keeps all other admin pages and their order. */
export function excludeBuiltInPages<T extends { slug: string }>(pages: readonly T[]): T[] {
  const reserved = new Set<string>(RESERVED_MENU_PAGE_SLUGS);
  return pages.filter((page) => !reserved.has(page.slug.trim().toLowerCase()));
}

/**
 * Custom Pages menu injection — published admin-managed pages with
 * show_in_menu=true remain data-driven. Reserved Information & Support pages
 * are loaded separately and grouped by their known slug.
 */
export async function getMenuCustomPages(supabase: SupabaseClient<Database>) {
  const { data, error } = await supabase
    .from('custom_pages')
    .select('slug, title, menu_icon')
    .eq('show_in_menu', true)
    .order('menu_order');

  if (error) {
    console.error('getMenuCustomPages failed:', error.message);
    return [];
  }
  return excludeBuiltInPages(data ?? []);
}

/**
 * Resolve only known Information & Support destinations. The public-read RLS
 * policy filters unpublished pages, so missing/unpublished slots stay hidden
 * instead of rendering a link that leads to /page/[slug]'s 404 state.
 */
export async function getInformationSupportPages(supabase: SupabaseClient<Database>) {
  const { data, error } = await supabase
    .from('custom_pages')
    .select('slug, title, menu_icon')
    .in('slug', [...INFORMATION_SUPPORT_PAGE_SLUGS])
    .order('menu_order');

  if (error) {
    console.error('getInformationSupportPages failed:', error.message);
    return [];
  }
  return data ?? [];
}
