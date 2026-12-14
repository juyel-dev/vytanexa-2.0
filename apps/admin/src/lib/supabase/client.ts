import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { auth } from '@vytanexa/firebase';
import { createFirestoreDataClient } from '@vytanexa/firebase/data-access';

/**
 * Browser-side Admin Firestore data client.
 */
export function createClient(): SupabaseClient<Database> {
  return createFirestoreDataClient({
    resolveUserId: () => auth.currentUser?.uid ?? null,
    isAdmin: true,
  }) as unknown as SupabaseClient<Database>;
}