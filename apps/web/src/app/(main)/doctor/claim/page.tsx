import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { TopBarSection } from '@/components/layout/TopBar';
import { ClaimForm } from '@/components/doctor-portal/ClaimForm';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getDoctorForClaim, getMyDoctorHome, getMyOpenClaim } from '@/lib/queries/doctor-portal';
import { getLocalizedField } from '@/lib/i18n';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('doctorPortal');
  return { title: `${t('claim.title')} | Vytanexa`, robots: { index: false, follow: false } };
}

const SLUG_RE = /^[a-z0-9-]{1,120}$/;

export default async function DoctorClaimPage({ searchParams }: { searchParams: { doctor?: string } }) {
  const t = await getT('doctorPortal');
  const slug = typeof searchParams.doctor === 'string' && SLUG_RE.test(searchParams.doctor) ? searchParams.doctor : null;

  const supabase = createClient();
  const currentUser = await getCurrentUser(supabase);
  if (!currentUser) {
    const back = slug ? `/doctor/claim?doctor=${slug}` : '/doctor/claim';
    redirect(`/auth/login?returnUrl=${encodeURIComponent(back)}`);
  }

  // Already a doctor, or a claim is open: the dashboard shows the right state.
  const [home, openClaim] = await Promise.all([getMyDoctorHome(supabase), getMyOpenClaim(supabase, currentUser.authUser.id)]);
  if (home || openClaim) redirect('/doctor');

  const doctor = slug ? await getDoctorForClaim(supabase, slug) : null;

  return (
    <>
      <TopBarSection title={t('claim.title')} backHref={slug ? `/doctors/${slug}` : '/'} />
      {doctor ? (
        <ClaimForm doctorId={doctor.id} doctorName={getLocalizedField(doctor.name_translations)} />
      ) : (
        <p className="mx-auto max-w-[480px] px-4 py-8 text-[14px] leading-6 text-neutral-600">{t('claim.missingDoctor')}</p>
      )}
    </>
  );
}
