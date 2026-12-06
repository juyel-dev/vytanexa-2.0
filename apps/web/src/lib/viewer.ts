import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { providerProfile } from '@/lib/auth-profile';
import { PUBLIC_NAME_FALLBACK, publicDisplayName } from '@/lib/public-name';

export type Viewer = { userId: string; displayName: string };

/**
 * The signed-in person behind a request, with the name we may show publicly.
 * Always derived on the server from the account: a name sent by the browser is never trusted.
 * Priority: the name they set in their profile, then their sign-in provider's name, then their email.
 */
export async function getViewer(supabase: SupabaseClient<Database>): Promise<Viewer | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from('users').select('name').eq('id', user.id).maybeSingle();
  const displayName =
    publicDisplayName(profile?.name, providerProfile(user).name, user.email) || PUBLIC_NAME_FALLBACK;
  return { userId: user.id, displayName };
}
