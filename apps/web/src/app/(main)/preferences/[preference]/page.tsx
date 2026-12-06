import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TopBarSection } from '@/components/layout/TopBar';
import { SettingsClient } from '@/components/settings/SettingsClient';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getT } from '@vytanexa/i18n/server';

const PREFERENCE_ROUTES = {
  language: { label: 'language', section: 'language' },
  location: { label: 'location', section: 'location' },
  notifications: { label: 'notificationPreferences', section: 'notifications' },
} as const;

type PreferenceRoute = keyof typeof PREFERENCE_ROUTES;

function getPreferenceRoute(value: string) {
  return Object.prototype.hasOwnProperty.call(PREFERENCE_ROUTES, value)
    ? PREFERENCE_ROUTES[value as PreferenceRoute]
    : null;
}

export async function generateMetadata({
  params,
}: {
  params: { preference: string };
}): Promise<Metadata> {
  const route = getPreferenceRoute(params.preference);
  const t = await getT('more');
  return { title: (route ? t(route.label) : t('sections.preferences')) + ' | Vytanexa' };
}

const DEFAULT_PREFS = { general: true, emergency: true, articles: true };

/** Focused destination for one Preferences shortcut from the More menu. */
export default async function PreferenceDetailPage({
  params,
}: {
  params: { preference: string };
}) {
  const route = getPreferenceRoute(params.preference);
  if (!route) notFound();

  const supabase = createClient();
  const [currentUser, t] = await Promise.all([getCurrentUser(supabase), getT('more')]);

  return (
    <>
      <TopBarSection title={t(route.label)} backHref="/more" />
      <SettingsClient
        section={route.section}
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
