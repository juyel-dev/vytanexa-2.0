# Dependency audit (production dependencies)

Date: 2026-12-04. Command: `npm audit --omit=dev` at the repo root. Result: 10 findings (1 critical, 6 high, 3 moderate).
All of them are fixed only by a **major** upgrade, so none can be closed by a safe patch bump.

## What the findings are, and whether they reach us

| Package (installed) | Finding | Fixed in | Applies to Vytanexa? |
|---|---|---|---|
| `next` 14.2.35 (web, admin) | ~30 advisories. The serious ones: DoS with Server Components / Server Actions, SSRF in rewrites and in Server Actions on custom servers, cache poisoning, middleware bypass (Pages Router i18n), XSS with CSP nonces and `beforeInteractive` scripts, RCE in the Image Optimization API (SVG/AVIF) and on Windows hosts | 15.5.2x, and the SVG image RCE needs 16.x | **Partly.** The admin app has one Server Action (`(auth)/oauth/consent/actions.ts`), so the Server Action DoS advisories are in scope there. Image Optimizer advisories: the web app sets `images.unoptimized: true`, and on Vercel the optimizer is Vercel's own. Custom-server, Windows and self-hosted-only advisories do not apply. **The Server Components / Server Actions DoS and the cache-poisoning ones can apply to any Next 14 deployment**, including Vercel, and Next 14 no longer receives fixes. |
| `next-intl` 3.26.5 | Open redirect; prototype pollution only with `experimental.messages.precompile` | 4.x | Open redirect: only if locale routing middleware is used (the apps do not use `next-intl/middleware`). Precompile is not enabled. **Low.** |
| `zod` 4.6.5 (inside `@serwist/build`, build tooling) | Memory exhaustion on oversized constrained collections | 4.6.6+ | Build-time only. **No runtime exposure.** |
| `zod` 3.25.76 (web, admin) | Same advisory is reported against the whole range below 4.6.6 | 4.6.7 | Request bodies are JSON limited by the platform body size before validation. **Low**; fix comes with a zod 4 migration. |
| `@serwist/*`, `glob`, `minimatch` | Build-time tool chain | newer serwist | Build only. **No runtime exposure.** |
| `postcss` | Source-map path / XSS in CSS stringify | with next | Build-time, processes our own CSS only. **No runtime exposure.** |

## Verdict

The one finding that matters is **Next 14 being end-of-life**. Everything else is build-time or low. We should plan the upgrade; it must not be a rushed patch.

## Upgrade plan (not started)

1. **Branch `chore/next-15`**, web first, admin second (separate PRs; admin has the agent/MCP surface and is the more sensitive one).
2. Next 14 → **15.5.x (latest patch)**: requires **React 19**. Run the official codemod (`npx @next/codemod@latest upgrade`). Main edits: `params`, `searchParams`, `cookies()`, `headers()` become async; `fetch` is no longer cached by default (check every `revalidate` we rely on, ISR pages especially).
3. `next-intl` 3 → 4 and `@serwist/next` bump (service worker is the riskiest part: re-verify offline `/emergency` and the private-route cache exclusions from #165).
4. Re-check the report-only CSP (#152): Next 15.5.x also fixes the nonce XSS advisory, which makes the later nonce phase safer.
5. Decide 15.5.x vs 16: the SVG image-optimizer RCE is fixed only in 16, but is not reachable here (`unoptimized: true`, Vercel's optimizer). Prefer 15.5.x first, 16 later.
6. Zod 3 → 4 as a **separate** PR (many schemas, error message shape changes).

## Acceptance for each upgrade PR

- `npm test`, typecheck, `i18n:check`, `next build` green; Vercel preview READY.
- OpenCode QA run on the preview: ISR pages refresh, install ribbon, `/emergency` offline, admin lists, agent/MCP operations.
- Rollback = revert the PR; no migration is involved.
