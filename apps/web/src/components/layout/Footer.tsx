import Image from 'next/image';
import Link from 'next/link';
import { Sora } from 'next/font/google';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  Droplet,
  FlaskConical,
  Mail,
  MessageCircleQuestion,
  Newspaper,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { getT } from '@vytanexa/i18n/server';
import { createPublicClient } from '@/lib/supabase/public';
import { FooterInstallButton } from './FooterInstallButton';
import { SocialGlyph, resolveSocial } from './FooterSocial';
import packageJson from '../../../package.json';

// Display face for the footer's brand name, headings and CTA (Latin only; Bengali/Hindi
// fall back to the app's own display font). Scoped to this module so only the home page loads it.
const display = Sora({ subsets: ['latin'], weight: ['600', '700'], display: 'swap', variable: '--font-footer-display' });
const DISPLAY_FONT = { fontFamily: 'var(--font-footer-display), var(--font-bengali-display), var(--font-sans), sans-serif' } as const;

type FooterLink = { label: string; href: string };
type SocialLinks = Record<string, string>;
type Item = { label: string; href: string; external?: boolean; Icon?: LucideIcon };

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600';
const CARD = 'rounded-2xl border border-neutral-100 bg-white p-4 shadow-sm';
const HEADING = 'mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500';
/** Two columns pushed to the card's left and right edges so the card feels balanced. */
const SPREAD = 'grid grid-cols-[auto_auto] justify-between gap-x-4';

function ItemLink({ item, className }: { item: Item; className: string }) {
  const content = (
    <>
      {item.Icon && (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          <item.Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
      )}
      <span className="min-w-0">{item.label}</span>
    </>
  );
  return item.external ? (
    <a href={item.href} className={className} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  ) : (
    <Link href={item.href} className={className}>
      {content}
    </Link>
  );
}

/** Icon list: the primary navigation columns (Explore / Community). */
function NavColumn({ title, items }: { title: string; items: Item[] }) {
  return (
    <nav aria-label={title} className="min-w-0">
      <h2 className={HEADING} style={DISPLAY_FONT}>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <ItemLink
              item={item}
              className={`flex min-h-[44px] items-center gap-2.5 rounded-lg text-[13px] font-medium text-neutral-800 transition-colors hover:text-brand-600 ${FOCUS}`}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Quiet text list: secondary links (Help / Legal) with hairline separators. */
function TextColumn({ title, items }: { title: string; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={title} className="min-w-0">
      <h2 className={HEADING} style={DISPLAY_FONT}>{title}</h2>
      <ul className="divide-y divide-neutral-100">
        {items.map((item) => (
          <li key={item.href + item.label}>
            <ItemLink
              item={item}
              className={`flex min-h-[40px] items-center text-[13px] text-neutral-600 transition-colors hover:text-brand-600 ${FOCUS}`}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ContactRow({ href, Icon, children }: { href: string; Icon: LucideIcon; children: string }) {
  return (
    <a
      href={href}
      className={`mx-auto flex min-h-[44px] max-w-full items-center justify-center gap-3 rounded-lg text-[13px] font-medium text-neutral-800 transition-colors hover:text-brand-600 ${FOCUS}`}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </a>
  );
}

/**
 * Footer — VYTANEXA-BLUEPRINT.md § S04 Footer (redesign, see ADR/issues #96-#98).
 *
 * Mobile-first, inside the centered 480px column. Deliberately does NOT repeat
 * what is already on screen elsewhere: no 108 strip (hero pill + FAB) and no
 * language switch (top bar). Red is not used here.
 *
 * Data: `app_settings` through the cookie-less public client (Next Data Cache,
 * ~5 min) instead of a per-request DB hit. Admin-written `social_links`,
 * `contact_*` and `footer_links` are honoured; built-in defaults guarantee
 * About/Privacy/Terms are always present (they live at /page/<slug>).
 * Report / support / partner links open in-app forms (custom pages `report-wrong-info`,
 * `support`, `list-your-practice`) so they work without an email client or a configured address.
 */
export async function Footer() {
  const supabase = createPublicClient();
  const t = await getT('footer');
  const tCommon = await getT('common');

  const { data: settings } = await supabase
    .from('app_settings')
    .select('app_name, social_links, footer_links, contact_phone, contact_email')
    .eq('id', 1)
    .single();

  const appName = settings?.app_name ?? 'Vytanexa';
  const email = settings?.contact_email?.trim() || '';
  const phone = settings?.contact_phone?.trim() || '';
  const socialLinks = (settings?.social_links as SocialLinks | null) ?? {};
  const adminLinks = (settings?.footer_links as FooterLink[] | null) ?? [];

  const explore: Item[] = [
    { label: t('doctors'), href: '/doctors', Icon: Stethoscope },
    { label: t('hospitals'), href: '/hospitals', Icon: Building2 },
    { label: t('labTests'), href: '/health/lab-tests', Icon: FlaskConical },
    { label: t('symptoms'), href: '/symptoms', Icon: Activity },
  ];
  const community: Item[] = [
    { label: t('articles'), href: '/community/articles', Icon: Newspaper },
    { label: t('qa'), href: '/community/qa', Icon: MessageCircleQuestion },
    { label: t('polls'), href: '/community/polls', Icon: BarChart3 },
    { label: t('bloodServices'), href: '/health/blood-services', Icon: Droplet },
  ];
  const help: Item[] = [
    { label: t('about'), href: '/page/about-us' },
    // In-app forms (custom pages with a report_form block): no email client needed, work for everyone.
    { label: t('reportWrong'), href: '/page/report-wrong-info' },
    { label: t('contact'), href: '/page/support' },
    { label: t('feedback'), href: '/page/support' },
  ];

  const defaults: Item[] = [
    { label: t('privacy'), href: '/page/privacy' },
    { label: t('terms'), href: '/page/terms' },
  ];
  const known = new Set(defaults.map((d) => d.href));
  const extras: Item[] = adminLinks
    .filter((l) => l?.href && l?.label && !known.has(l.href))
    .map((l) => ({ label: l.label, href: l.href, external: /^https?:/i.test(l.href) || undefined }));
  const legal = [...defaults, ...extras];

  const social = Object.entries(socialLinks).filter(([, url]) => Boolean(url));

  const richTags = {
    warn: (chunks: React.ReactNode) => (
      <span className="rounded-md bg-accent-500/20 px-1 py-0.5 font-bold text-[#92400E]">{chunks}</span>
    ),
    sos: (chunks: React.ReactNode) => (
      <span className="mx-0.5 inline-block rounded-md bg-emergency-600 px-1.5 py-0.5 font-bold text-white">{chunks}</span>
    ),
  };

  return (
    <footer
      className={`${display.variable} mt-8 rounded-t-[28px] border-t border-neutral-200 bg-gradient-to-b from-brand-50 to-white px-4 pb-8 pt-7 text-center`}
    >
      {/* Brand */}
      <div className="flex flex-col items-center">
        <Image
          src="/brand/vytanexa-symbol.svg"
          alt=""
          width={56}
          height={56}
          className="h-14 w-14 rounded-2xl bg-white p-2.5 shadow-md ring-1 ring-brand-600/10"
        />
        <p className="mt-3 text-[22px] font-bold leading-tight tracking-tight text-brand-600" style={DISPLAY_FONT}>
          {appName}
        </p>
        <p className="mt-0.5 text-[12px] font-medium text-neutral-500">{tCommon('tagline')}</p>
      </div>
      <p className="mx-auto mt-3 max-w-[320px] text-[13px] leading-relaxed text-neutral-600">{t('mission')}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-600/15">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
          {t('trustVerified')}
        </span>
        <span className="inline-flex items-center rounded-full bg-life-50 px-3 py-1.5 text-[11px] font-semibold text-life-700">
          {t('trustFree')}
        </span>
      </div>

      {/* Primary navigation */}
      <div className={`mt-6 text-left ${SPREAD} ${CARD}`}>
        <NavColumn title={t('explore')} items={explore} />
        <NavColumn title={t('community')} items={community} />
      </div>

      {/* Partner CTA */}
      {/* Partner CTA opens an in-app form (page_submissions) the team can follow up on. */}
      <Link
          href="/page/list-your-practice"
          className={`group relative mt-4 flex flex-col items-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 to-brand-600 px-4 py-5 text-white shadow-sm ${FOCUS} focus-visible:ring-offset-2`}
        >
          <Image
            src="/brand/vytanexa-symbol.svg"
            alt=""
            width={120}
            height={120}
            aria-hidden
            className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 opacity-[0.1] brightness-0 invert"
          />
          <span className="relative block">
            <b className="block text-[16px] font-bold text-white" style={DISPLAY_FONT}>{t('partnerTitle')}</b>
            <span className="mt-0.5 block text-[12px] text-white/85">{t('partnerBody')}</span>
          </span>
          <span className="relative inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-[13px] font-bold text-brand-700 shadow-sm transition-transform group-hover:scale-[1.03]">
            {t('partnerCta')}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </span>
      </Link>

      {/* Secondary links */}
      <div className={`mt-4 text-left ${SPREAD} ${CARD}`}>
        <TextColumn title={t('help')} items={help} />
        <TextColumn title={t('legal')} items={legal} />
      </div>

      {/* Connect */}
      {(social.length > 0 || phone || email) && (
        <div className={`mt-4 ${CARD}`}>
          <h2 className={HEADING} style={DISPLAY_FONT}>{t('connect')}</h2>
          {social.length > 0 && (
            <ul
              className="mb-2 mt-3 grid gap-2.5"
              style={{ gridTemplateColumns: `repeat(${Math.min(social.length, 5)}, minmax(0, 1fr))` }}
            >
              {social.map(([key, url]) => {
                const brand = resolveSocial(key);
                return (
                  <li key={key}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('social', { name: brand.name })}
                      style={{ backgroundColor: `${brand.color}14` }}
                      className={`flex h-12 w-full items-center justify-center rounded-2xl ring-1 ring-black/5 transition-all hover:-translate-y-0.5 hover:shadow-md ${FOCUS}`}
                    >
                      <SocialGlyph brand={brand} />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          {phone && (
            <ContactRow href={`tel:${phone.replace(/[^\d+]/g, '')}`} Icon={Phone}>
              {phone}
            </ContactRow>
          )}
          {email && (
            <ContactRow href={`mailto:${email}`} Icon={Mail}>
              {email}
            </ContactRow>
          )}
        </div>
      )}

      <FooterInstallButton />

      {/* Disclaimer */}
      <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-accent-500/30 bg-gradient-to-br from-accent-50 via-white to-[#FFF1F2] px-4 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-500/20 text-[#B45309]">
          <ShieldAlert className="h-5 w-5" aria-hidden />
        </span>
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#B45309]" style={DISPLAY_FONT}>
          {t('disclaimerTitle')}
        </p>
        <p className="text-[12.5px] leading-[1.9] text-neutral-700">{t.rich('disclaimer', richTags)}</p>
      </div>

      {/* Legal line */}
      <div className="mt-6 flex flex-col items-center gap-2 text-[11px] text-neutral-400">
        <p>
          © {new Date().getFullYear()} {appName} · v{packageJson.version}
        </p>
        <p className="inline-flex items-center gap-2 font-medium text-neutral-500">
          <span className="flex gap-0.5" aria-hidden>
            <i className="h-1.5 w-3 rounded-full bg-[#FF9933]" />
            <i className="h-1.5 w-3 rounded-full bg-white ring-1 ring-neutral-300" />
            <i className="h-1.5 w-3 rounded-full bg-[#138808]" />
          </span>
          {t('madeIn')}
        </p>
      </div>
    </footer>
  );
}
