const createNextIntlPlugin = require('next-intl/plugin');
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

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
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // Full CSP needs per-request nonces for Next inline scripts; until then only
  // the framing directive is enforced (clickjacking), see issue "security headers".
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Content-Security-Policy-Report-Only', value: CSP_REPORT_ONLY }] : []),
];

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@vytanexa/agent-mcp', '@vytanexa/firebase'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
  async headers() {
    // The consent page must never be framed (clickjacking) or cached, and must not leak the request id.
    return [
      // Everything except /oauth (which has its own stricter set below).
      { source: '/((?!oauth).*)', headers: SECURITY_HEADERS },
      {
        source: '/oauth/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
  // Deploy target: admin.vytanexa.app subdomain (ADMIN-PANEL-SPEC.md § A02)
  // — never the main consumer domain. Configured at the Vercel project
  // level in Phase 6, not here.
};

module.exports = withNextIntl(nextConfig);