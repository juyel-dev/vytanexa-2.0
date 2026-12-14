import type { Metadata, Viewport } from 'next';
import { Hind_Siliguri, Noto_Sans_Bengali, Plus_Jakarta_Sans } from 'next/font/google';
import { getMessages } from 'next-intl/server';
import { PwaProvider } from '@/components/pwa/PwaProvider';
import { FirebaseProvider } from '@/components/firebase/FirebaseProvider';
import { GuidePromptProvider } from '@/components/guide/GuidePromptProvider';
import { I18nProvider } from '@vytanexa/i18n/client';
import './globals.css';
import { cookies } from 'next/headers';
import { isValidLocale, defaultLocale, localeConfig } from '@/i18n/config';
import { getPublicAppSettings } from '@/lib/app-settings';
import { getT } from '@vytanexa/i18n/server';
import { brandIcon } from '@/lib/brand-assets';

// Self-hosted via next/font (no external Google Fonts network request
// at runtime — S22 performance budget). Exposed as CSS variables so
// Tailwind's fontFamily.bengali / fontFamily.sans (packages/config/
// design-tokens.js) resolve to the actual loaded font, not a fallback.
const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bengali-display',
  display: 'swap',
});

const notoSansBengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bengali-body',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  // Preserve the admin-configurable favicon override while ensuring
  // every deployment has the canonical Vytanexa mark as its default.
  const [settings, tCommon, tSeo] = await Promise.all([
    getPublicAppSettings(),
    getT('common'),
    getT('seo'),
  ]);
  const faviconUrl = settings?.favicon_url;

  return {
    title: `Vytanexa — ${tCommon('tagline')}`,
    description: `Vytanexa — ${tSeo('defaultDescription')}`,
    // Manifest comes from app/manifest.ts (auto-linked); iOS needs these
    // explicitly for a proper standalone Home Screen app.
    applicationName: 'Vytanexa',
    appleWebApp: { capable: true, title: 'Vytanexa', statusBarStyle: 'default' },
    formatDetection: { telephone: false },
    // An admin-configured favicon is an override: when set it is the only
    // browser icon, as before. Otherwise ship the full brand set (ICO for
    // legacy/tab strips, SVG for modern browsers, 192px PNG for Chrome, and
    // an opaque 180px apple-touch-icon for iOS). Explicit entries are required:
    // in Next 14 any `icons` config suppresses the file-based app/icon.svg and
    // app/apple-icon.png links, so they are declared here with a cache-bust
    // version.
    icons: faviconUrl
      ? { icon: faviconUrl, shortcut: faviconUrl, apple: brandIcon('/apple-icon.png') }
      : {
          icon: [
            { url: brandIcon('/favicon.ico'), sizes: '16x16 32x32 48x48 64x64', type: 'image/x-icon' },
            { url: brandIcon('/icon.svg'), sizes: 'any', type: 'image/svg+xml' },
            { url: brandIcon('/icons/icon-192x192.png'), sizes: '192x192', type: 'image/png' },
          ],
          shortcut: brandIcon('/favicon.ico'),
          apple: { url: brandIcon('/apple-icon.png'), sizes: '180x180', type: 'image/png' },
        },
  };
}

// Separate from generateMetadata() per Next.js 14's split — themeColor
// (and other viewport-affecting fields) moved out of Metadata into
// their own export. Matches manifest.json's theme_color (#1756C8,
// brand-600) so the browser chrome and the installed PWA agree.
export const viewport: Viewport = {
  themeColor: '#1756C8',
  width: 'device-width',
  initialScale: 1,
  // viewport-fit=cover lets the installed app draw under notches; safe-area
  // insets are applied in globals.css / fixed bars.
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // S22 + I18N-ARCHITECTURE.md: cookie-based locale (no URL prefix, S02
  // §7). The same `locale` cookie set by onboarding's LanguageStep and
  // settings' LanguageSheet is read here and threaded into both `lang=`
  // and `<I18nProvider>`, which mounts next-intl's own client provider
  // internally — components use `useT()`/`useLocalizedField()` from
  // `@vytanexa/i18n/client` (or the app-bound `lib/i18n-client.ts`
  // wrapper), never `next-intl` directly. Server-side, `getLocalizedField`
  // (`lib/i18n.ts`) resolves the identical cookie independently, since
  // Server Components can read `cookies()` synchronously and Client
  // Components cannot — see I18N-ARCHITECTURE.md § 4 for why these are two
  // symmetric implementations of one fallback chain, not two disconnected
  // locale sources (which was the original bug).
  const rawLocale = cookies().get('locale')?.value;
  const locale = isValidLocale(rawLocale) ? rawLocale : defaultLocale;
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      className={`${hindSiliguri.variable} ${notoSansBengali.variable} ${plusJakartaSans.variable}`}
    >
      <body>
        <I18nProvider locale={locale} config={localeConfig} messages={messages}>
          {/*
            BUGFIX (2026-09): the app had zero responsive/desktop styling
            anywhere in the codebase (confirmed: zero sm:/md:/lg:/xl:
            Tailwind usages in apps/web/src). On viewports wider than a
            phone, mobile-width flex/card layouts stretched full-bleed
            edge-to-edge, which reads as broken rather than intentional.
            This wraps every route group (main/seo/auth) in a single
            centered "app shell" column — a no-op on mobile (already
            narrower than 480px) and a bounded, centered column on
            desktop, matching how e.g. X/Twitter Web and WhatsApp Web
            present a mobile-shaped app inside a wide browser window.
            BottomNav and EmergencyFAB are fixed-position and therefore
            NOT bounded by this wrapper automatically (fixed positioning
            escapes normal-flow ancestors) — they're centered/offset to
            match this same 480px column independently; see BottomNav.tsx
            and EmergencyFAB.tsx.
          */}
          <FirebaseProvider>
            <GuidePromptProvider>
              <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-white lg:border-x lg:border-neutral-200 lg:shadow-sm">
                {children}
              </div>
              <PwaProvider />
            </GuidePromptProvider>
          </FirebaseProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
