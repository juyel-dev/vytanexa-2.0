import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { createFirestoreDataClient } from '@vytanexa/firebase/data-access';
import { FIREBASE_SESSION_COOKIE, verifyFirebaseIdToken } from '@vytanexa/firebase/server';

/**
 * Server Component / Route Handler data client — unified Cloud Firestore
 * access layer scoped to the verified Firebase session cookie user.
 */
export function createClient(): SupabaseClient<Database> {
  let token: string | undefined;
  try {
    token = cookies().get(FIREBASE_SESSION_COOKIE)?.value;
  } catch {
    token = undefined;
  }

  let cachedUidPromise: Promise<string | null> | null = null;
  const resolveUserId = () => {
    if (!token) return Promise.resolve(null);
    if (!cachedUidPromise) {
      cachedUidPromise = verifyFirebaseIdToken(token).then((v) => v?.uid ?? null);
    }
    return cachedUidPromise;
  };

  return createFirestoreDataClient({
    resolveUserId,
  }) as unknown as SupabaseClient<Database>;
}
