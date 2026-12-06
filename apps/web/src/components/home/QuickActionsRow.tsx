import Link from 'next/link';
import { Stethoscope, Building2, FlaskConical, Siren } from 'lucide-react';
import { getT } from '@vytanexa/i18n/server';

/**
 * Quick Actions Row — four fixed shortcuts. One brand colour for the everyday three;
 * red is reserved for emergency so it is the only thing that stands out.
 */
export async function QuickActionsRow() {
  const t = await getT('home.quickActionsSection');
  const ACTIONS = [
    { href: '/doctors', label: t('findDoctors'), icon: Stethoscope, urgent: false },
    { href: '/hospitals', label: t('findHospitals'), icon: Building2, urgent: false },
    { href: '/health/lab-tests', label: t('labTests'), icon: FlaskConical, urgent: false },
    { href: '/emergency', label: t('emergencyContact'), icon: Siren, urgent: true },
  ];

  return (
    <section className="grid grid-cols-4 gap-2.5 px-4 py-4">
      {ACTIONS.map(({ href, label, icon: Icon, urgent }) => (
        <Link
          key={href}
          href={href}
          className="group flex flex-col items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-1 pb-3 pt-3.5 shadow-card transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          <span
            className={`flex h-12 w-12 items-center justify-center rounded-full ${
              urgent ? 'bg-emergency-50 text-emergency-600' : 'bg-brand-50 text-brand-600'
            }`}
          >
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <span className="whitespace-pre-line text-center text-[12px] font-medium leading-tight text-neutral-800">{label}</span>
        </Link>
      ))}
    </section>
  );
}
