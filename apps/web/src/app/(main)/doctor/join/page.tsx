import type { Metadata } from 'next';
import { TopBarSection } from '@/components/layout/TopBar';
import { JoinClient } from '@/components/doctor-portal/JoinClient';
import { getT } from '@vytanexa/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('doctorPortal');
  return { title: `${t('join.title')} | Vytanexa`, robots: { index: false, follow: false } };
}

export default async function DoctorJoinPage() {
  const t = await getT('doctorPortal');
  return (
    <>
      <TopBarSection title={t('join.title')} backHref="/" />
      <JoinClient />
    </>
  );
}
