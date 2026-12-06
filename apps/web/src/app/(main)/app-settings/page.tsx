import type { Metadata } from 'next';
import { TopBarSection } from '@/components/layout/TopBar';
import { SettingsClient } from '@/components/settings/SettingsClient';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('more');
  return { title: `${t('sections.appSettings')} | Vytanexa` };
}

const DEFAULT_PREFS = { general: true, emergency: true, articles: true };

/** App-specific maintenance and data controls, separate from user preferences. */
export default async function AppSettingsPage() {
  const supabase = createClient();
  const [currentUser, t] = await Promise.all([getCurrentUser(supabase), getT('more')]);

  return (
    <>
      <TopBarSection title={t('sections.appSettings')} backHref="/more" />
      <SettingsClient
        section="app-settings"
        isSignedIn={!!currentUser}
        initialPrefs={{
          ...DEFAULT_PREFS,
          ...((currentUser?.profile.notification_prefs as Partial<typeof DEFAULT_PREFS> | null) ?? {}),
          emergency: true,
        }}
      />
    </>
  );
}
