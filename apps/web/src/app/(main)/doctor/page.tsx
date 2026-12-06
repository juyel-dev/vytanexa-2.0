import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { TopBarSection } from '@/components/layout/TopBar';
import { DashboardHome } from '@/components/doctor-portal/DashboardHome';
import { PendingClaim } from '@/components/doctor-portal/PendingClaim';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getMyDoctorHome, getMyOpenClaim } from '@/lib/queries/doctor-portal';
import { profileCompleteness } from '@/lib/doctor-portal';
import { getLocalizedField } from '@/lib/i18n';
import { getT } from '@vytanexa/i18n/server';
import { BTN_PRIMARY } from '@/components/auth/ui';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('doctorPortal');
  return { title: `${t('title')} | Vytanexa`, robots: { index: false, follow: false } };
}

/**
 * Doctor dashboard (`/doctor`). The doctor role is data, not a second login: a user is a doctor
 * when `doctor_accounts` links their account to a profile. Everyone else sees either their open
 * claim or an explanation of how to claim.
 */
export default async function DoctorDashboardPage() {
  const supabase = createClient();
  const currentUser = await getCurrentUser(supabase);
  if (!currentUser) redirect('/auth/login?returnUrl=%2Fdoctor');

  const t = await getT('doctorPortal');
  const home = await getMyDoctorHome(supabase);

  if (home) {
    const { percent, missing } = profileCompleteness(home);
    return (
      <>
        <TopBarSection title={t('title')} backHref="/more" />
        <DashboardHome
          name={getLocalizedField(home.name_translations)}
          slug={home.slug}
          status={home.verification_status}
          hidden={home.hidden_by_doctor}
          registrationUnverified={home.registration_unverified}
          views={home.view_count}
          chambers={home.chamber_count}
          percent={percent}
          missing={missing}
        />
      </>
    );
  }

  const claim = await getMyOpenClaim(supabase, currentUser.authUser.id);
  if (claim) {
    return (
      <>
        <TopBarSection title={t('title')} backHref="/more" />
        <PendingClaim claimId={claim.id} doctorName={claim.doctorNames ? getLocalizedField(claim.doctorNames) : null} />
      </>
    );
  }

  return (
    <>
      <TopBarSection title={t('title')} backHref="/more" />
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 py-8">
        <h1 className="text-[20px] font-bold text-neutral-900">{t('notDoctor.title')}</h1>
        <p className="text-[14px] leading-6 text-neutral-600">{t('notDoctor.body')}</p>
        <Link href="/doctors" className={BTN_PRIMARY}>
          {t('notDoctor.browse')}
        </Link>
      </div>
    </>
  );
}
