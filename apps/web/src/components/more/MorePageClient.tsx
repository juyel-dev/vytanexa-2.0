'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { InstallStepsSheet } from '@/components/pwa/InstallStepsSheet';
import { useInstall } from '@/components/pwa/useInstall';
import { useT } from '@vytanexa/i18n/client';
import { useAuthMethods } from '@/lib/use-auth-methods';
import { signOut as firebaseSignOut } from 'firebase/auth';
import { auth as firebaseAuth } from '@vytanexa/firebase';
import { getInformationSupportGroup } from '@/lib/queries/more-page';
import {
  CalendarClock,
  ChevronRight,
  Download,
  Droplet,
  FlaskConical,
  Globe,
  Heart,
  Info,
  HelpCircle,
  Languages,
  LogOut,
  MapPin,
  MessageCircle,
  Newspaper,
  ScrollText,
  ShieldCheck,
  Siren,
  Star,
  Stethoscope,
  Trash2,
  UserRound,
  BarChart3,
} from 'lucide-react';

type MenuIconKey = keyof typeof CUSTOM_PAGE_ICONS;
const CUSTOM_PAGE_ICONS = { ScrollText, ShieldCheck, MessageCircle, Globe } as const;

type CurrentUserView = {
  name: string | null;
  avatarUrl: string | null;
} | null;

type CustomPageLink = { slug: string; title: string; menu_icon: string | null };
type InformationSupportPage = CustomPageLink;

const APP_VERSION = '1.0.0';

/** Admin's menu_icon is free text: a Lucide key OR an emoji. */
function resolveMenuIcon(menuIcon: string | null): {
  icon?: React.ComponentType<{ className?: string }>;
  emoji?: string;
} {
  const value = menuIcon?.trim();
  if (!value) return { icon: Globe };
  if (value in CUSTOM_PAGE_ICONS) return { icon: CUSTOM_PAGE_ICONS[value as MenuIconKey] };
  return value.length <= 8 ? { emoji: value } : { icon: Globe };
}

function pageLabel(slug: string, t: ReturnType<typeof useT<'more'>>) {
  switch (slug.trim().toLowerCase()) {
    case 'about-vytanexa':
    case 'about':
      return t('aboutVytanexa');
    case 'support':
      return t('support');
    case 'faq':
      return t('faq');
    case 'user-guide':
      return t('userGuide');
    case 'terms':
      return t('termsOfUse');
    case 'privacy':
      return t('privacyPolicy');
    case 'license':
      return t('license');
    case 'copyright-notice':
      return t('copyrightNotice');
    case 'whats-new':
      return t('whatsNew');
    case 'changelog':
      return t('changelog');
    default:
      return slug;
  }
}

export function MorePageClient({
  currentUser,
  customPages,
  infoSupportPages,
  showQA,
  showPolls,
  isDoctor,
}: {
  currentUser: CurrentUserView;
  customPages: CustomPageLink[];
  infoSupportPages: InformationSupportPage[];
  showQA: boolean;
  showPolls: boolean;
  isDoctor: boolean;
}) {
  const router = useRouter();
  const t = useT('more');
  const tc = useT('common');
  const tAccount = useT('account');
  const tSettings = useT('settings');
  const tPortal = useT('doctorPortal');
  const { canInstall, install, stepsOpen, closeSteps } = useInstall();
  const authMethods = useAuthMethods();
  const signInAvailable = !!authMethods && (authMethods.phone || authMethods.google);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);

  /**
   * Clear only disposable caches. Keep precached app assets and emergency
   * content so offline emergency access remains available.
   */
  const handleClearCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((key) => !key.includes('precache') && key !== 'emergency-pages' && key !== 'emergency-data')
            .map((key) => window.caches.delete(key))
        );
      }
    } catch {
      // Cache cleanup is best-effort and must not interrupt the More page.
    } finally {
      setClearingCache(false);
    }
    setCacheCleared(true);
    window.setTimeout(() => setCacheCleared(false), 2500);
  };

  const aboutPage =
    infoSupportPages.find((page) => page.slug === 'about-vytanexa') ??
    infoSupportPages.find((page) => page.slug === 'about');
  const helpPages = infoSupportPages.filter((page) => getInformationSupportGroup(page.slug) === 'help');
  const legalPages = infoSupportPages.filter((page) => getInformationSupportGroup(page.slug) === 'legal');
  const updatePages = infoSupportPages.filter((page) => getInformationSupportGroup(page.slug) === 'updates');

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError(false);
    try {
      await firebaseSignOut(firebaseAuth).catch(() => {});
      const res = await fetch('/api/auth/signout', { method: 'POST' });
      if (!res.ok) throw new Error('signout failed');
      setConfirmSignOut(false);
      router.refresh();
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-theme(spacing.topbar)-theme(spacing.navbar))] bg-paper px-4 pb-24 pt-4">
      {!currentUser && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white px-4 py-3.5">
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold text-neutral-900">{t('guestAccount')}</span>
            <span className="mt-0.5 block text-[12px] text-neutral-500">{t('guestMode')}</span>
          </span>
          {signInAvailable && (
            <Link
              href="/auth/login"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-brand-600 px-4 text-[13px] font-semibold text-white active:bg-brand-700"
            >
              {t('signInOrCreateAccount')}
            </Link>
          )}
        </div>
      )}

      {currentUser && (
        <MenuSection title={t('sections.myAccount')}>
          <div className="flex min-h-[64px] items-center gap-3.5 px-4 py-3">
            <UserAvatar src={currentUser.avatarUrl} name={currentUser.name} className="h-11 w-11 text-[18px]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-neutral-900">{t('accountOverview')}</span>
              <span className="mt-0.5 block truncate text-[13px] text-neutral-500">
                {currentUser.name ?? tAccount('defaultUserName')}
              </span>
            </span>
          </div>
          {isDoctor && <MenuRow href="/doctor" icon={Stethoscope} label={tPortal('cta.dashboard')} />}
          <MenuRow href="/account/profile" icon={UserRound} label={t('editProfile')} />
          <MenuRow href="/account#delete-account" icon={Trash2} label={t('deleteAccount')} />
        </MenuSection>
      )}

      <MenuSection title={t('sections.healthcare')}>
        <MenuRow href="/symptoms" icon={Stethoscope} label={t('symptoms')} />
        <MenuRow href="/health/lab-tests" icon={FlaskConical} label={t('labTests')} />
        <MenuRow href="/health/blood-services" icon={Droplet} label={t('bloodServices')} />
        <MenuRow href="/emergency" icon={Siren} label={t('emergencyServices')} />
      </MenuSection>

      <MenuSection title={t('sections.community')}>
        <MenuRow href="/community/articles" icon={Newspaper} label={t('healthMagazine')} />
        {showQA && <MenuRow href="/community/qa" icon={HelpCircle} label={t('communityQa')} />}
        {showPolls && <MenuRow href="/community/polls" icon={BarChart3} label={t('healthPolls')} />}
      </MenuSection>

      {currentUser && (
        <MenuSection title={t('sections.myActivity')}>
          <MenuRow href="/account/favorites" icon={Heart} label={tAccount('rows.favorites')} />
          <MenuRow href="/account/history" icon={CalendarClock} label={t('appointmentRequests')} />
          <MenuRow href="/account/qa" icon={MessageCircle} label={t('myQuestions')} />
          <MenuRow href="/account/reviews" icon={Star} label={tAccount('rows.myReviews')} />
        </MenuSection>
      )}

      <MenuSection title={t('sections.preferences')}>
        <MenuRow href="/preferences/location" icon={MapPin} label={t('location')} />
        <MenuRow href="/preferences/language" icon={Languages} label={t('language')} />
        <MenuRow href="/preferences/notifications" icon={ShieldCheck} label={t('notificationPreferences')} />
      </MenuSection>

      {(aboutPage || helpPages.length > 0 || legalPages.length > 0 || updatePages.length > 0 || customPages.length > 0) && (
        <MenuSection title={t('sections.informationSupport')}>
          {aboutPage && (
            <MenuRow
              href={'/page/' + aboutPage.slug}
              icon={Info}
              label={t('aboutVytanexa')}
            />
          )}
          {helpPages.length > 0 && (
            <>
              <MenuSubheading>{t('sections.helpAndSupport')}</MenuSubheading>
              {helpPages.map((page) => (
                <MenuRow
                  key={page.slug}
                  href={'/page/' + page.slug}
                  icon={resolveMenuIcon(page.menu_icon).icon}
                  emoji={resolveMenuIcon(page.menu_icon).emoji}
                  label={pageLabel(page.slug, t)}
                />
              ))}
            </>
          )}
          {legalPages.length > 0 && (
            <>
              <MenuSubheading>{t('sections.legalAndPolicies')}</MenuSubheading>
              {legalPages.map((page) => (
                <MenuRow
                  key={page.slug}
                  href={'/page/' + page.slug}
                  icon={resolveMenuIcon(page.menu_icon).icon}
                  emoji={resolveMenuIcon(page.menu_icon).emoji}
                  label={pageLabel(page.slug, t)}
                />
              ))}
            </>
          )}
          {updatePages.length > 0 && (
            <>
              <MenuSubheading>{t('sections.updates')}</MenuSubheading>
              {updatePages.map((page) => (
                <MenuRow
                  key={page.slug}
                  href={'/page/' + page.slug}
                  icon={resolveMenuIcon(page.menu_icon).icon}
                  emoji={resolveMenuIcon(page.menu_icon).emoji}
                  label={pageLabel(page.slug, t)}
                />
              ))}
            </>
          )}
          {customPages.map((page) => {
            const resolved = resolveMenuIcon(page.menu_icon);
            return (
              <MenuRow
                key={page.slug}
                href={'/page/' + page.slug}
                icon={resolved.icon}
                emoji={resolved.emoji}
                label={page.title}
              />
            );
          })}
        </MenuSection>
      )}

      <MenuSection title={t('sections.appSettings')}>
        {canInstall && (
          <button type="button" onClick={() => void install()} className={ROW_CLASS}>
            <RowContent icon={Download} label={t('installApp')} />
          </button>
        )}
        {currentUser && (
          <MenuRow href="/app-settings" icon={Download} label={t('downloadMyData')} />
        )}
        <button
          type="button"
          onClick={() => void handleClearCache()}
          disabled={clearingCache}
          className={ROW_CLASS}
          aria-live="polite"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-neutral-500">
            <Trash2 className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 text-[15px] font-medium text-neutral-900">
            {clearingCache ? '…' : cacheCleared ? tSettings('cacheCleared') : t('clearCache')}
          </span>
        </button>
        <div className="flex min-h-[56px] items-center gap-3.5 px-4 py-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-neutral-500">
            <Globe className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 text-[15px] font-medium text-neutral-900">{t('appVersionLabel')}</span>
          <span className="text-[13px] text-neutral-500">Vytanexa v{APP_VERSION}</span>
        </div>
      </MenuSection>

      {currentUser && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
          <button
            type="button"
            onClick={() => setConfirmSignOut(true)}
            className="flex min-h-[56px] w-full items-center gap-3.5 px-4 text-left text-[15px] font-medium text-emergency-600 transition-colors hover:bg-emergency-50 active:bg-emergency-50 focus-visible:outline-offset-[-2px]"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center">
              <LogOut className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
            </span>
            {t('signOut')}
          </button>
        </div>
      )}

      <InstallStepsSheet open={stepsOpen} onClose={closeSteps} />

      {confirmSignOut && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-black/40 px-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('signOutConfirm')}
            className="w-full max-w-sm rounded-2xl bg-white p-5"
          >
            <p className="mb-4 text-center text-[15px] font-semibold text-neutral-900">
              {t('signOutConfirm')}
            </p>
            {signOutError && (
              <p role="alert" className="mb-3 text-center text-[12px] text-emergency-600">{tc('error')}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setConfirmSignOut(false);
                  setSignOutError(false);
                }}
                className="h-11 flex-1 rounded-md border border-neutral-200 text-[14px] font-semibold text-neutral-700"
              >
                {tc('cancel')}
              </button>
              <button
                onClick={handleSignOut}
                disabled={signingOut}
                className="h-11 flex-1 rounded-md bg-emergency-600 text-[14px] font-semibold text-white disabled:opacity-60"
              >
                {signingOut ? '...' : t('signOut')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ROW_CLASS =
  'flex min-h-[56px] w-full items-center gap-3.5 px-4 py-2.5 text-left transition-colors hover:bg-neutral-50 active:bg-neutral-100 focus-visible:outline-offset-[-2px]';

type RowIcon = React.ComponentType<{ className?: string; strokeWidth?: number | string }>;

function MenuSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="px-2 pb-2 text-[13px] font-semibold text-neutral-600">{title}</h2>
      <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        {children}
      </div>
    </section>
  );
}

function MenuSubheading({ children }: { children: React.ReactNode }) {
  return <div className="bg-neutral-50/70 px-4 py-2 text-[12px] font-semibold text-neutral-500">{children}</div>;
}

function RowContent({
  icon: Icon,
  emoji,
  label,
}: {
  icon?: RowIcon;
  emoji?: string;
  label: string;
}) {
  return (
    <>
      <span className="relative flex h-6 w-6 shrink-0 items-center justify-center text-neutral-500">
        {Icon ? (
          <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <span className="text-[20px] leading-none" aria-hidden="true">{emoji}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[15px] font-medium text-neutral-900">{label}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden="true" />
    </>
  );
}

function MenuRow({
  href,
  icon,
  emoji,
  label,
}: {
  href: string;
  icon?: RowIcon;
  emoji?: string;
  label: string;
}) {
  return (
    <Link href={href} className={ROW_CLASS}>
      <RowContent icon={icon} emoji={emoji} label={label} />
    </Link>
  );
}

