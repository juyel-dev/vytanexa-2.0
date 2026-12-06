# PROJECT-CONTEXT.md — Vytanexa

> **2026-11-27: `main` history was rewritten (42 commits have new hashes; file contents unchanged). If your clone or branch is older than that, read `docs/operations/GIT-HISTORY-REWRITE-2026-11-27.md` before you push anything.**

**Read this file FIRST, every session, before touching anything else.**
Its job: let any future Claude session (or any human) reconstruct full
project context in under 2 minutes, without re-reading 4,000+ lines of
spec across the other documents.

---

## 1. WHAT THIS IS

**Vytanexa** (Vita + Nexa = "life-connection system") — a nationwide
(all-India) healthcare discovery & coordination platform. Doctor/
hospital directory, lab-test finder, blood services, emergency access,
health community (Q&A/polls/articles). Formerly "USS" (উত্তরবঙ্গ
স্বাস্থ্য সেতু), was North-Bengal-only; renamed and rescoped to
nationwide in this build.

**Owner/Product Decision-Maker:** Juyel Hossain — non-technical,
20, based in North Bengal, India. Delegates ALL technical/architecture
decisions. Prefers minimal back-and-forth; wants autonomous, confident
decision-making, not repeated clarifying questions.

**My role on this project (Claude):** Not just a document-writer —
treated as Senior Architect / Lead Engineer / Product Strategist / CTO
for this specific project. I make the calls, explain them briefly,
and Juyel course-corrects when needed rather than approving every step.

---

## 2. SOURCE OF TRUTH — THE 3 SPEC DOCUMENTS

| File | Contents | Status |
|---|---|---|
| `VYTANEXA-BLUEPRINT.md` | User-facing app, S01-S22, full screen-by-screen UX/UI spec | ✅ Complete |
| `DATABASE-SCHEMA.md` | 37-table PostgreSQL/Supabase schema, Parts 1-5, RLS everywhere | ✅ Complete |
| `ADMIN-PANEL-SPEC.md` | "Ultra God Mode" admin app, A01-A15 | ✅ Complete |

**These three files are authoritative.** If code and spec ever
disagree, that's a bug to reconcile — update whichever is wrong,
don't silently let them drift apart. `packages/database/migrations/`
is auto-extracted FROM `DATABASE-SCHEMA.md` (see §5) — the markdown is
still the source, not the .sql files.

---

## 3. KEY ARCHITECTURE DECISIONS (Non-Obvious, Don't Re-Litigate)

```
✅ Next.js (App Router, TypeScript) for BOTH user app and admin panel
✅ Monorepo: apps/web (user), apps/admin (admin), packages/* (shared)
✅ Supabase (Postgres) — single project serves both apps
✅ i18n: cookie-based locale, NOT URL-prefixed (/doctors not /bn/doctors)
✅ DB content i18n: JSONB *_translations columns, not separate tables
✅ Soft-delete everywhere (deleted_at), nothing hard-deleted
✅ RLS enforces business rules at the DB layer (defense in depth) —
   e.g. unverified doctors are UNREADABLE publicly at the RLS level,
   not just filtered in app queries
✅ Locations: ONE self-referencing table (state→district→sub-district→
   ward), fully dynamic, admin-created, zero pre-seeded data
✅ Ambulance services: standalone table, NOT folded into hospitals
   (fields diverge too much; providers may be independent)
✅ Subscriptions: polymorphic (entity_type/entity_id), shared between
   doctors & hospitals — one income-stream engine, not one-off tables
✅ Custom pages: JSONB block-based builder (S19/A09) — admin adds
   pages with zero code deploy
✅ God Mode (homepage order, theme, footer, flags) is super_admin-only
✅ NO payment gateway wired yet — subscriptions granted manually by
   admin (A12) until a gateway (Razorpay likely, India-first) is chosen
✅ NO appointment booking calendar — `leads` captures INTENT only,
   explicitly not a confirmed booking system
✅ Analytics events table uses BIGSERIAL not UUID (write-volume reasons),
   designed for monthly partitioning at scale
✅ PRODUCTION DATA RULE: zero demo/dummy/seed data anywhere, ever,
   unless Juyel explicitly asks — empty states instead
```

---

## 4. REPO & CREDENTIALS

**Repo:** `github.com/juyel-dev/Vytanexa` (public)
**Working method established:** Claude uses a GitHub PAT (provided
per-session by Juyel, short-lived, he revokes after use) to commit
directly — small incremental commits, one logical change each, pushed
immediately after each edit. No large uncommitted batches of work.

**Supabase:** LIVE — project "Vytanexa" (ref `lfrvzdhonsnemdfmxthw`,
region ap-southeast-2, Postgres 17), created and connected by Juyel via
the Supabase MCP connector + a GitHub↔Supabase integration on the same
repo. Full schema (32 tables, migrations 0001-0007) applied and
verified. Real anon/service-role keys exist in `apps/web/.env.local`
and `apps/admin/.env.local` locally (gitignored, never committed).

**Vercel:** Not yet provisioned.

**⚠️ Security note for future sessions:** any credential pasted into
chat is inherently exposed in conversation history. Treat every
provided token as short-lived by design; never assume a previously-seen
token in an old transcript is still valid — ask for a fresh one if
credentials are needed and none are present in the current session.

---

## 5. CURRENT STATE OF THE REPO (Update This Section As Work Progresses)

**⚠️ For the exact session checkpoint (what's uncommitted, exact next
step, gotchas discovered mid-session), read `CHECKPOINT.md` FIRST —
it supersedes the summary below whenever the two disagree, and gets
rewritten at the end of every session while this section only gets a
periodic refresh.**

```
Vytanexa/
├── VYTANEXA-BLUEPRINT.md       ✅ complete (S01-S22 spec)
├── DATABASE-SCHEMA.md          ✅ complete (Parts 1-7, 39 tables)
├── ADMIN-PANEL-SPEC.md         ✅ complete (A01-A15 spec, A01-A15 built — admin panel feature-complete)
├── PROJECT-CONTEXT.md          ✅ this file
├── IMPLEMENTATION-ROADMAP.md   ✅ phased build checklist (phase-level)
├── TODO.md                     ✅ granular execution checklist (item-level, authoritative)
├── CHECKPOINT.md               ✅ exact session handoff state — READ THIS FIRST
├── packages/database/migrations/  0001-0014, all applied live
├── packages/database/types.ts  generated from live schema (after 0014)
├── apps/web/                   Next.js user app — S01-S22 complete, see below
└── apps/admin/                 Admin panel — A01-A15 COMPLETE (all 15 sections, admin feature-complete)
```

**Live Supabase:** project "Vytanexa" (ref `lfrvzdhonsnemdfmxthw`),
39+ tables (+ `reviews.user_id`, migration 0014), full RLS, migrations
0001-0014 applied and hardened. **The project auto-pauses on
inactivity (free tier)** — every session so far has needed
`Supabase:restore_project` at least once. This is normal, not a bug;
`Supabase:get_project` returning `status: "INACTIVE"` or MCP calls
timing out both mean "restore it," not "something is broken."

**apps/web build progress** (screens implemented against live data,
verified via typecheck + build each time — see `TODO.md` for the
authoritative checklist):
```
✅ Phase 0-1 (scaffold, DB wiring)
✅ S01-S02 (design tokens, routing shell, nav)
✅ S03 (onboarding, auth pages)
✅ S04 (Home, all 13 sections)
✅ S05 (Search, all states + voice)
✅ S06 (Doctor List)
✅ S07 (Doctor Profile — "most critical page")
✅ S08 (Hospital List + Detail)
✅ S09 (Symptoms List + Detail, incl. migration 0011)
✅ S10 (Lab & Diagnostic Test Search)
✅ S11 (Blood Services, incl. migrations 0012/0013)
✅ S12 (Emergency System — FAB + full /emergency page)
✅ District filtering retrofit (S08/S10/S11, using S12-discovered LocationChip)
✅ S13 (Articles — list + detail)
✅ S14 (Q&A Community — feature-flag gated)
✅ S15 (Polls + Data Report cross-cutting action)
✅ S16 (More page)
✅ S17 (Account — 6 pages, incl. migration 0014)
✅ S18 (Settings)
✅ S19 (Custom Page Renderer — all 12 block types)
✅ S20 (Notifications Center)
✅ S21 (SEO Landing Pages + sitemap.xml + robots.txt)
✅ S22 (Infrastructure: next-intl i18n, PWA, Auth middleware, ui-store)
✅ Cross-cutting passes (Zod validation, rate-limit coverage, error bounds, a11y)
✅ Admin Panel (apps/admin) — A01-A15 COMPLETE (shell/auth/dashboard + Locations/Categories/Doctors/Hospitals/Ambulance/Blood + God Mode + Custom Pages + Articles/Q&A + Polls/Notifications + Subscriptions/Ads + Leads + AdminUsers/Audit + Analytics/Settings)
✅ Phase 6 Hardening — RLS static audit 37/36/42, perf both apps typecheck+build clean (admin 58 routes 89-104kB, web 54 routes 87-111kB with onboarding 162kB noted), no dummy/dev artifacts, CSV template ready, payment deferred with manual grant, Vercel build verified
⏭️ Launch — Real location CSV import (Juyel) → Vercel `vercel --prod` (admin.vytanexa.app) → payment gateway when ready
```

**Last major milestone:** Phase 6 Hardening complete, verified (typecheck
clean for both workspaces, admin 58 routes 89.6-104kB + web 54 routes 87.6-
111kB, static RLS 37 tables/36 RLS/42 policies, grep no `console.log`/`dummy`,
CSV template ready, payment manual-grant ready). **Both apps are now
production-ready** — `apps/web` S01-S22 + `apps/admin` A01-A15 + hardening.
Next is user-driven launch steps: import locations via A04, `vercel --prod`
with `SUPABASE_*` env, then payment gateway. See `TODO.md` Phase 6 &
`IMPLEMENTATION-ROADMAP.md` Phase 6.

---

## 6. HOW TO RESUME WORK IN A NEW SESSION

1. **Read `CHECKPOINT.md` first** — exact next step, uncommitted work,
   session-specific gotchas. This file (§5 above) is the durable summary;
   CHECKPOINT.md is the precise "start here" pointer.
2. Check `TODO.md` for the authoritative, granular execution checklist.
3. Check `IMPLEMENTATION-ROADMAP.md` for the phase-level view.
4. If credentials (GitHub PAT / Supabase keys) aren't in the current
   conversation, ask Juyel for fresh ones rather than assuming old
   ones still work.
5. Continue in small, incrementally-committed steps — think before
   writing code, verify (typecheck + build) before committing, push
   immediately after each verified change.
6. Update `TODO.md` checkboxes and this file's §5 as milestones
   complete — both are only useful if kept current. Replace
   `CHECKPOINT.md`'s content with a fresh checkpoint at each natural
   pause point, rather than letting it grow unbounded.
