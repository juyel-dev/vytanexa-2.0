'use client';

import { PushToggle } from '@/components/pwa/PushToggle';
import { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ChevronRight } from 'lucide-react';
import { LanguageSheet } from './LanguageSheet';
import { useLocationNames } from '@/lib/use-location-names';
import { LANGUAGE_NAMES, useResolvedLocale } from '@/lib/i18n-client';
import { useT } from '@vytanexa/i18n/client';
import { useAuthMethods } from '@/lib/use-auth-methods';

// LocationPickerSheet pulls in the browser Supabase client for district/state
// queries, so keep it out of the initial bundle until the sheet is opened.
const LocationPickerSheet = dynamic(
  () => import('@/components/layout/LocationPickerSheet').then((m) => m.LocationPickerSheet),
  { ssr: false }
);

type NotificationPrefs = { general: boolean; emergency: boolean; articles: boolean };
type SettingsSection = 'preferences' | 'language' | 'location' | 'notifications' | 'app-settings';

/**
 * Shared settings controls. Menu shortcuts may request one focused control;
 * the Preferences and App Settings routes retain their compact landing views.
 */
export function SettingsClient({
  section,
  isSignedIn,
  initialPrefs,
}: {
  section: SettingsSection;
  isSignedIn: boolean;
  initialPrefs: NotificationPrefs;
}) {
  const { districtName } = useLocationNames();
  const t = useT('settings');
  const tCommon = useT('common');
  const [languageOpen, setLanguageOpen] = useState(section === 'language');
  const [locationOpen, setLocationOpen] = useState(section === 'location');
  const language = useResolvedLocale();
  const authMethods = useAuthMethods();
  const signInAvailable = !!authMethods && (authMethods.phone || authMethods.google);
  const [prefs, setPrefs] = useState(initialPrefs);
  const [exportSent, setExportSent] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [toggleError, setToggleError] = useState(false);

  const showLanguage = section === 'preferences' || section === 'language';
  const showLocation = section === 'preferences' || section === 'location';
  const showNotifications = section === 'preferences' || section === 'notifications';

  const handleToggle = async (key: 'general' | 'articles') => {
    const nextValue = !prefs[key];
    setToggleError(false);
    setPrefs((previous) => ({ ...previous, [key]: nextValue }));

    try {
      const response = await fetch('/api/account/notification-prefs', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: nextValue }),
      });
      if (!response.ok) throw new Error('Unable to update notification preferences');
    } catch {
      setPrefs((previous) => ({ ...previous, [key]: !nextValue }));
      setToggleError(true);
    }
  };

  const handleDataExport = async () => {
    if (exporting || exportSent) return;
    setExporting(true);
    setExportFailed(false);

    try {
      const response = await fetch('/api/account/data-export-request', { method: 'POST' });
      if (!response.ok) throw new Error('Unable to request data export');
      setExportSent(true);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-paper px-4 pb-10 pt-3">
      {showLanguage && (
        <Card id="language">
          <SettingsRow
            id="language-setting"
            icon="🌐"
            label={t('language')}
            value={LANGUAGE_NAMES[language] ?? language}
            onClick={() => setLanguageOpen(true)}
          />
        </Card>
      )}

      {showLanguage && (
        <LanguageSheet
          open={languageOpen}
          onClose={() => setLanguageOpen(false)}
          currentLanguage={language}
          isSignedIn={isSignedIn}
        />
      )}

      {showLocation && (
        <Card id="location">
          <SettingsRow
            id="location-setting"
            icon="📍"
            label={t('location')}
            value={districtName ?? tCommon('select')}
            onClick={() => setLocationOpen(true)}
          />
          <LocationPickerSheet open={locationOpen} onClose={() => setLocationOpen(false)} />
        </Card>
      )}

      {showNotifications && <PushToggle compact />}

      {showNotifications && (
        <Card id="notifications" title={t('notifications')}>
          {isSignedIn ? (
            <>
              <ToggleRow
                label={t('notifGeneral')}
                checked={prefs.general}
                onChange={() => handleToggle('general')}
              />
              <ToggleRow label={t('notifEmergency')} checked locked />
              <ToggleRow
                label={t('notifArticles')}
                checked={prefs.articles}
                onChange={() => handleToggle('articles')}
              />
              {toggleError && (
                <p role="alert" className="pb-2 text-[13px] text-emergency-600">{tCommon('error')}</p>
              )}
            </>
          ) : signInAvailable ? (
            <Link
              href="/auth/login"
              className="mb-2 block rounded-lg bg-brand-50 px-3 py-3 text-[14px] font-semibold text-brand-700"
            >
              {t('signInForNotifications')}
            </Link>
          ) : null}
        </Card>
      )}

      {section === 'app-settings' && (
        isSignedIn ? (
          <Card id="download-data" title={t('privacy')}>
            <button
              type="button"
              onClick={() => void handleDataExport()}
              disabled={exportSent || exporting}
              className="flex min-h-[52px] w-full items-center justify-between text-left disabled:opacity-60"
            >
              <span className="text-[15px] text-neutral-900">
                {exportSent ? t('exportRequestSent') : exporting ? '…' : t('downloadMyData')}
              </span>
              {!exportSent && <ChevronRight className="h-4 w-4 text-neutral-300" />}
            </button>
            {exportFailed && <p role="alert" className="pb-2 text-[13px] text-emergency-600">{tCommon('error')}</p>}
          </Card>
        ) : null
      )}
    </div>
  );
}

function SettingsRow({
  id,
  icon,
  label,
  value,
  onClick,
}: {
  id?: string;
  icon: string;
  label: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      className="scroll-mt-24 flex min-h-[52px] w-full items-center justify-between"
    >
      <span className="text-[15px] text-neutral-900">
        {icon} {label}
      </span>
      <span className="flex items-center gap-1 text-[13px] text-neutral-500">
        {value}
        <ChevronRight className="h-4 w-4 text-neutral-300" />
      </span>
    </button>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
  locked,
}: {
  label: string;
  checked: boolean;
  onChange?: () => void;
  locked?: boolean;
}) {
  const t = useT('settings');
  const className = [
    'relative h-7 w-12 shrink-0 rounded-full transition-colors',
    checked ? 'bg-brand-600' : 'bg-neutral-200',
    locked ? 'opacity-60' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="flex min-h-[52px] items-center justify-between">
      <span className="text-[15px] text-neutral-900">
        {label} {locked && <span className="text-[12px] text-neutral-500">{t('locked')}</span>}
      </span>
      <button
        type="button"
        onClick={locked ? undefined : onChange}
        disabled={locked}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={className}
      >
        <span
          className={[
            'absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          ].join(' ')}
        />
      </button>
    </div>
  );
}

/** A titled group in one white rounded card, matching the More page. */
function Card({ id, title, children }: { id?: string; title?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-5 scroll-mt-24 first:mt-3">
      {title && <h2 className="px-2 pb-2 text-[13px] font-semibold text-neutral-600">{title}</h2>}
      <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white px-4">
        {children}
      </div>
    </section>
  );
}
