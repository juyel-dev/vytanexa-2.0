# Content-Security-Policy plan (issue #152)

## Where we are
- Enforced today (both apps): `frame-ancestors 'none'` (plus `X-Frame-Options: DENY`), `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy`.
- Phase 1 (this change): `Content-Security-Policy-Report-Only` with a strict policy, production only. It blocks nothing.
  Violations appear in the browser console as `[Report Only] Refused to ...`.

## Why not a nonce yet
Next.js 14 needs a per-request nonce for its inline bootstrap scripts. A nonce changes on every request, so every page
would have to render dynamically. That ends ISR / static caching for the whole user app (the reason the public pages are
fast and cheap). Phase 1 therefore keeps `script-src 'self' 'unsafe-inline'` and makes every OTHER directive strict.
That already blocks: plugin / `<object>` content, base-tag injection, form posts to other origins, framing,
connections to unknown origins (data exfiltration), and loading scripts from other hosts.

## The policy (web and admin)
```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https:; font-src 'self' data:;
connect-src 'self' https://*.supabase.co wss://*.supabase.co;
worker-src 'self'; manifest-src 'self'; media-src 'self'; frame-src 'none'; object-src 'none';
base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```
`img-src https:` is deliberate: admins may use any https image URL (ads, covers) and Google profile photos load directly.
Web push uses the browser push service through the service worker, which `connect-src` does not govern.

## Phases
1. Report-only (now). Browse every main screen in a production build with the console open (guest and signed-in, web
   and admin, bn/en/hi, install flow, push toggle, offline page). Record each `[Report Only]` line.
2. Fix or allow-list what is legitimate. Do not add `*` or `data:` to `script-src`.
3. Enforce: rename the header to `Content-Security-Policy` (keep `frame-ancestors` in it). Ship to admin first.
4. Optional hardening: replace `'unsafe-inline'` for scripts with hashes (Next's SRI hash support) or nonces only for
   routes that are already dynamic (admin). Do not nonce the ISR public pages.

## Rollback
Remove the one `Content-Security-Policy-Report-Only` entry. Report-only cannot break a page.
