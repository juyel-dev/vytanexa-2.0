import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { TopBarSection } from '@/components/layout/TopBar';
import { AccountHomeClient } from '@/components/account/AccountHomeClient';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { providerProfile } from '@/lib/auth-profile';
import { getFavorites, getLeadsHistory, getMyQuestions, getMyReviews } from '@/lib/queries/account';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('account');
  return { title: `${t('pageTitle')} | Vytanexa` };
}

/**
 * Account Home — VYTANEXA-BLUEPRINT.md § S17, "Auth-Guarded". Every
 * `/account/*` page redirects guests to sign-in rather than rendering
 * anything — checked per-page (not via a shared layout guard) since
 * each page needs the resolved `currentUser` anyway for its own
 * queries, and a per-page check keeps that data-fetching co-located
 * with the guard rather than split across a layout + page boundary.
 */
export default async function AccountPage() {
  const supabase = createClient();
  const currentUser = await getCurrentUser(supabase);

  if (!currentUser) {
    redirect('/auth/login?returnUrl=/account');
  }

  const provider = providerProfile(currentUser.authUser);
  const t = await getT('account');
  const userId = currentUser.authUser.id;
  const [{ doctors, hospitals }, history, questions, reviews] = await Promise.all([
    getFavorites(supabase, userId),
    getLeadsHistory(supabase, userId),
    getMyQuestions(supabase),
    getMyReviews(supabase),
  ]);

  return (
    <>
      <TopBarSection title={t('pageTitle')} backHref="/more" />
      <AccountHomeClient
        name={currentUser.profile.name ?? provider.name}
        avatarUrl={provider.avatarUrl}
        email={currentUser.profile.email ?? currentUser.authUser.email ?? null}
        phone={currentUser.profile.phone}
        counts={{
          favorites: doctors.length + hospitals.length,
          history: history.length,
          questions: questions.length,
          reviews: reviews.length,
        }}
      />
    </>
  );
}
