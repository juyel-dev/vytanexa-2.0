'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { providerProfile } from '@/lib/auth-profile';
import { publicDisplayName } from '@/lib/public-name';

export type ViewerState =
  | { state: 'loading' }
  | { state: 'guest' }
  | { state: 'user'; publicName: string; avatarUrl: string | null };

/**
 * Who is looking at this page, read client-side so cached (ISR) pages stay static and shared.
 * This is only for display ("Posting as ..."); the server re-derives the name from the account.
 */
export function useViewer(): ViewerState {
  const [viewer, setViewer] = useState<ViewerState>({ state: 'loading' });
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    const apply = (user: Parameters<typeof providerProfile>[0] & { email?: string | null } | undefined) => {
      if (cancelled) return;
      if (!user) return setViewer({ state: 'guest' });
      const p = providerProfile(user);
      setViewer({ state: 'user', publicName: publicDisplayName(p.name, user.email), avatarUrl: p.avatarUrl });
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session?.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => apply(session?.user));
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);
  return viewer;
}
