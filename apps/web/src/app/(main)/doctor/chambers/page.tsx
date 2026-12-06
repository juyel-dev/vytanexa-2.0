import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { TopBarSection } from '@/components/layout/TopBar';
import { ChambersEditor } from '@/components/doctor-portal/ChambersEditor';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getAreaOptions, getMyDoctorProfile } from '@/lib/queries/doctor-edit';
import { getLocalizedField } from '@/lib/i18n';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('doctorPortal');
  return { title: `${t('chambers.title')} | Vytanexa`, robots: { index: false, follow: false } };
}

export default async function DoctorChambersPage() {
  const supabase = createClient();
  const currentUser = await getCurrentUser(supabase);
  if (!currentUser) redirect('/auth/login?returnUrl=%2Fdoctor%2Fchambers');
  const mine = await getMyDoctorProfile(supabase);
  if (!mine) redirect('/doctor');

  const t = await getT('doctorPortal');
  const areas = (await getAreaOptions(supabase)).map((l) => ({ id: l.id, label: getLocalizedField(l.name_translations) }));
  return (
    <>
      <TopBarSection title={t('chambers.title')} backHref="/doctor" />
      <ChambersEditor chambers={mine.chambers} areas={areas} />
    </>
  );
}
