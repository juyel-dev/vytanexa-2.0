import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { auth } from '@vytanexa/firebase';
import { createFirestoreDataClient } from '@vytanexa/firebase/data-access';

/**
 * Browser-side data client — unified Cloud Firestore access layer scoped
 * to the currently signed-in Firebase Auth user.
 */
export function createClient(): SupabaseClient<Database> {
  return createFirestoreDataClient({
    resolveUserId: () => auth.currentUser?.uid ?? null,
  }) as unknown as SupabaseClient<Database>;
}
