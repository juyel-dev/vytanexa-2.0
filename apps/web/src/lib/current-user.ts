import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { getFirebaseServerUser } from '@/lib/auth-server';

type UserRow = Database['public']['Tables']['users']['Row'];

/**
 * Resolves the signed-in Firebase Auth user + app profile in one place.
 * Returns `null` for guests so callers render the guest/sign-in state.
 */
export async function getCurrentUser(supabase: SupabaseClient<Database>) {
  const fbUser = await getFirebaseServerUser();
  if (!fbUser) return null;

  const { data: existingProfile } = await supabase
    .from('users')
    .select('*')
    .eq('id', fbUser.uid)
    .maybeSingle();

  const now = new Date().toISOString();
  const profile: UserRow = existingProfile ?? {
    id: fbUser.uid,
    name: fbUser.name ?? null,
    phone: null,
    email: fbUser.email ?? null,
    preferred_language: 'bn',
    default_location_id: null,
    is_guest_converted: false,
    notification_prefs: { general: true, emergency: true, articles: true },
    deleted_at: null,
    created_at: now,
    updated_at: now,
  };

  return {
    authUser: {
      id: fbUser.uid,
      email: fbUser.email ?? undefined,
      user_metadata: {
        full_name: fbUser.name ?? undefined,
        avatar_url: fbUser.picture ?? undefined,
      },
    },
    profile,
  };
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
