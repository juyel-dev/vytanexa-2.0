import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { getFirebaseServerUser } from '@/lib/auth-server';
import { PUBLIC_NAME_FALLBACK, publicDisplayName } from '@/lib/public-name';

export type Viewer = { userId: string; displayName: string };

/**
 * The signed-in person behind a request, derived on the server from the verified
 * Firebase ID token cookie (never trusts a display name sent by the browser).
 */
export async function getViewer(supabase: SupabaseClient<Database>): Promise<Viewer | null> {
  const fbUser = await getFirebaseServerUser();
  if (!fbUser) return null;

  const { data: profile } = await supabase
    .from('users')
    .select('name')
    .eq('id', fbUser.uid)
    .maybeSingle();

  const displayName =
    publicDisplayName(profile?.name, fbUser.name, fbUser.email) || PUBLIC_NAME_FALLBACK;
  return { userId: fbUser.uid, displayName };
}
