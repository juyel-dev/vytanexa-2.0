import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { createFirestoreDataClient } from '@vytanexa/firebase/data-access';

export const PUBLIC_REVALIDATE_SECONDS = 300;

/**
 * Cookie-less Firestore data client for PUBLIC directory reads only.
 * Config/catalog tables use the built-in 5-minute TTL cache in `@vytanexa/firebase/data-access`
 * to minimize Spark read quota usage.
 */
export function createPublicClient(): SupabaseClient<Database> {
  return createFirestoreDataClient({
    userId: null,
  }) as unknown as SupabaseClient<Database>;
}
