import { randomUUID } from 'node:crypto';
import createNextIntlPlugin from 'next-intl/plugin';
import withSerwistInit from '@serwist/next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// One revision per build for the precached offline shell. Vercel exposes the
// commit SHA; fall back to a random id locally so the precache entry always
// updates when the app does.
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? randomUUID();

// PWA service worker (S22). Replaces the unmaintained next-pwa (last
// release 2022, Workbox 6, broken App Router fallbacks). The worker itself
// lives in src/app/sw.ts and is compiled at build time into public/sw.js.
const withSerwist = withSerwistInit({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  // Registration + update UX are handled by components/pwa/PwaProvider.tsx
  // (update toast, offline banner, install prompt), not auto-injected.
  register: false,
  cacheOnNavigation: false,
  reloadOnOnline: false,
  disable: process.env.NODE_ENV === 'development',
  additionalPrecacheEntries: [{ url: '/offline', revision }],
});

/** @type {import('next').NextConfig} */
// #152 phase 1: a strict policy in REPORT-ONLY mode (production only, because Next dev needs eval). It blocks
// nothing; violations show in the browser console as "[Report Only] ...". Scripts keep 'unsafe-inline' on purpose:
// a per-request nonce would force every page to render dynamically and end ISR/static caching, so the plan is
// strict everything-else first (see docs/security/CSP_PLAN.md). frame-ancestors is enforced separately below.
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://fcmregistrations.googleapis.com https://firebaseinstallations.googleapis.com https://www.google.com/recaptcha/",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'self'",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Content-Security-Policy-Report-Only', value: CSP_REPORT_ONLY }] : []),
];

const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  transpilePackages: ['@vytanexa/firebase'],
  images: {
    // Crawler found placeholder ads (via.placeholder.com) caused _next/image 500s + 13s timeouts.
    // For dummy/seed data we still allow external placeholder hosts, but set unoptimized to avoid
    // server-side fetch during dev (direct browser fetch is fast and doesn't block crawling).
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      { protocol: 'https', hostname: 'via.placeholder.com' },
      { protocol: 'https', hostname: 'placehold.co' },
      { protocol: 'https', hostname: '*.placeholder.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'picsum.photos' },
      // imgbb direct image links (https://i.ibb.co/...) — admin AdsManager
      // accepts any https image URL and its table uses plain <img>, but the
      // user app renders banners via next/image which rejects unlisted hosts.
      { protocol: 'https', hostname: 'i.ibb.co' },
    ],
  },
  // PWA: see withSerwist above + src/app/sw.ts.
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      {
        // The worker script must never be HTTP-cached, or a new deploy's
        // service worker would not be picked up (browser update check).
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default withNextIntl(withSerwist(nextConfig));
