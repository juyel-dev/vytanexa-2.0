import type { Metadata } from 'next';
import { TopBarSection } from '@/components/layout/TopBar';
import { MorePageClient } from '@/components/more/MorePageClient';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { providerProfile } from '@/lib/auth-profile';
import { getInformationSupportPages, getMenuCustomPages } from '@/lib/queries/more-page';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('nav');
  return { title: `${t('more')} | Vytanexa` };
}

/**
 * More Page — VYTANEXA-BLUEPRINT.md § S16 (`/more`). Server Component
 * resolves everything MorePageClient needs to render statelessly
 * (auth state, custom pages, feature flags, notification badge) —
 * the client component itself needs no data fetching of its own.
 */
export default async function MorePage() {
  const supabase = createClient();
  const t = await getT('nav');

  const [currentUser, customPages, infoSupportPages, showQA, showPolls] = await Promise.all([
    getCurrentUser(supabase),
    getMenuCustomPages(supabase),
    getInformationSupportPages(supabase),
    isFeatureEnabled(supabase, 'community_qa'),
    isFeatureEnabled(supabase, 'polls'),
  ]);

  const { data: doctorAccount } = currentUser ? await supabase.rpc('get_my_doctor_account') : { data: null };
  const provider = currentUser ? providerProfile(currentUser.authUser) : null;

  return (
    <>
      <TopBarSection title={t('more')} backHref="/" />
      <MorePageClient
        currentUser={
          currentUser
            ? {
                // Same sources as the Account page: profile name first, then the
                // sign-in provider's name; the provider photo is the avatar.
                name: currentUser.profile.name ?? provider?.name ?? null,
                avatarUrl: provider?.avatarUrl ?? null,
              }
            : null
        }
        customPages={customPages}
        infoSupportPages={infoSupportPages}
        showQA={showQA}
        showPolls={showPolls}
        isDoctor={Boolean(doctorAccount?.length)}
      />
    </>
  );
}
