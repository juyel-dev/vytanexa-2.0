'use client';

import { useFirebase } from '@/components/firebase/FirebaseProvider';
import { providerProfile } from '@/lib/auth-profile';
import { publicDisplayName } from '@/lib/public-name';

export type ViewerState =
  | { state: 'loading' }
  | { state: 'guest' }
  | { state: 'user'; publicName: string; avatarUrl: string | null };

/**
 * Who is looking at this page, read client-side from Firebase Auth so cached (ISR) pages stay static.
 * This is only for display ("Posting as ..."); the server re-derives the name from the verified token.
 */
export function useViewer(): ViewerState {
  const { authReady, user } = useFirebase();
  if (!authReady) return { state: 'loading' };
  if (!user) return { state: 'guest' };
  const p = providerProfile(user);
  return {
    state: 'user',
    publicName: publicDisplayName(p.name, user.email),
    avatarUrl: p.avatarUrl,
  };
}
