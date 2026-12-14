import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { createFirestoreDataClient } from '@vytanexa/firebase/data-access';

/**
 * Server-only Admin Firestore data client.
 *
 * HARD RULES:
 * - Only call from Route Handlers / Server Components / Server Actions after checking `requireRole` / `requireRoleApi`.
 * - Every mutation should be paired with `writeAudit(...)`.
 */
export function createServiceRoleClient(): SupabaseClient<Database> {
  return createFirestoreDataClient({
    isAdmin: true,
  }) as unknown as SupabaseClient<Database>;
}
