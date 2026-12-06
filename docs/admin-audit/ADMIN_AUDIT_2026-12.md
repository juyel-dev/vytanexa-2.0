# Vytanexa Admin App — Static Audit (2026-12)

**Scope:** `apps/admin` and its relationship to user-facing data read by `apps/web`  
**Snapshot:** `main`, inspected 2026-12-01  
**Method:** static source inspection through the GitHub repository connector. No files other than this audit document are changed by this audit branch.

## Executive summary

The admin shell is broadly present: all 29 sidebar destinations resolve to dashboard pages, and the 57 `/api/admin/**/route.ts` handlers have corresponding UI entry points or shared operator surfaces. The blood-donor and blood-inventory screen is present; inventory is a tab in the existing Blood manager, not a missing page.

Six actionable findings were verified:

| ID | Priority | Area | Finding | Confidence |
|---|---:|---|---|---|
| AUD-01 | P1 | API authorization | Redirect-based role guards remain in JSON Route Handlers, allowing denied writes to look successful to `fetch()` callers | verified |
| AUD-02 | P1 | Symptoms | Public symptom content has no admin editor or management route | verified |
| AUD-03 | P2 | Lists/queues | Several operator lists stop at hard-coded row caps without pagination | verified |
| AUD-04 | P2 | Reliability | Several pages ignore query errors and convert failures into empty/zero states | verified |
| AUD-05 | P2 | Diagnostic test catalog | Catalog has inline create only; no full admin maintenance workflow and create is not audited | verified |
| AUD-06 | P2 | Analytics | 7/30/90-day chart and ranking datasets are computed from at most 5,000 rows per query | verified |

P0 findings: none verified in the inspected source. This is not a claim that the live database or deployed runtime has no P0 issue.

## Phase 0 — inventory

### 0.1 Sidebar navigation vs dashboard pages

Every `NAV_GROUPS` href in `apps/admin/src/lib/nav-config.ts` has a matching page under `apps/admin/src/app/(dashboard)/`. No sidebar item without a page and no unexpected top-level dashboard page absent from the sidebar were found.

| Navigation href | Page file |
|---|---|
| `/` | `(dashboard)/page.tsx` |
| `/doctors` | `(dashboard)/doctors/page.tsx` |
| `/hospitals` | `(dashboard)/hospitals/page.tsx` |
| `/locations` | `(dashboard)/locations/page.tsx` |
| `/categories` | `(dashboard)/categories/page.tsx` |
| `/blood-donors` | `(dashboard)/blood-donors/page.tsx` |
| `/ambulance` | `(dashboard)/ambulance/page.tsx` |
| `/moderation/reviews` | `(dashboard)/moderation/reviews/page.tsx` |
| `/moderation/qa` | `(dashboard)/moderation/qa/page.tsx` |
| `/moderation/answers` | `(dashboard)/moderation/answers/page.tsx` |
| `/moderation/reports` | `(dashboard)/moderation/reports/page.tsx` |
| `/articles` | `(dashboard)/articles/page.tsx` |
| `/qa` | `(dashboard)/qa/page.tsx` |
| `/polls` | `(dashboard)/polls/page.tsx` |
| `/pages` | `(dashboard)/pages/page.tsx` |
| `/notifications` | `(dashboard)/notifications/page.tsx` |
| `/leads` | `(dashboard)/leads/page.tsx` |
| `/subscriptions` | `(dashboard)/subscriptions/page.tsx` |
| `/ads` | `(dashboard)/ads/page.tsx` |
| `/god-mode/homepage` | `(dashboard)/god-mode/homepage/page.tsx` |
| `/god-mode/theme` | `(dashboard)/god-mode/theme/page.tsx` |
| `/god-mode/footer` | `(dashboard)/god-mode/footer/page.tsx` |
| `/god-mode/flags` | `(dashboard)/god-mode/flags/page.tsx` |
| `/god-mode/menu` | `(dashboard)/god-mode/menu/page.tsx` |
| `/analytics` | `(dashboard)/analytics/page.tsx` |
| `/admins` | `(dashboard)/admins/page.tsx` |
| `/agent` | `(dashboard)/agent/page.tsx` |
| `/audit-log` | `(dashboard)/audit-log/page.tsx` |
| `/settings` | `(dashboard)/settings/page.tsx` |

Nested create/edit/detail pages also exist for doctors, hospitals, articles, polls and custom pages. The lack of a Symptoms page is not a nav mismatch: there is no Symptoms nav item either, but the user-facing Symptoms data is an operator-managed content set and currently has no admin surface (AUD-02).

### 0.2 Admin API route → UI coverage

The recursive repository tree contains **57** files under `apps/admin/src/app/api/admin/**/route.ts`. The route families below are connected to an operator surface; no isolated route family was identified as an obvious orphan. This mapping is based on source references and fetch call sites, not a live click-through.

| API route family | UI caller / surface |
|---|---|
| `admins`, `admins/[id]` | `AdminsManager` |
| `ads`, `ads/[id]` | `AdsManager` |
| `agent/actions/[id]/decide`, `agent/grants/preset`, `agent/grants`, `agent/tokens` | Agent approval and access panels |
| `ambulance`, `ambulance/[id]` | `AmbulanceManager` |
| `answers/bulk` | `AnswersQueue` |
| `app-settings/flags`, `footer`, `general`, `homepage`, `theme` | God-mode and Settings forms |
| `articles`, `articles/[id]` | `ArticlesTable`, `ArticleForm` |
| `blood-donors`, `blood-donors/[id]`, `blood-inventory` | `BloodManager` donor and inventory tabs |
| `categories`, `categories/[id]`, `categories/reorder` | `CategoriesManager` |
| `custom-pages`, `custom-pages/[id]`, `custom-pages/menu` | `PagesList`, `PageBuilder`, `MenuManager` |
| `doctors`, `doctors/[id]`, `doctors/bulk` | `DoctorsTable`, `DoctorForm` |
| `entity-search` | `SubscriptionsManager` entity autocomplete |
| `hospitals`, `hospitals/[id]` | `HospitalsTable`, `HospitalForm` |
| `leads/[id]` | `LeadsManager` |
| `locations`, `locations/[id]`, `locations/import` | `LocationsManager`, `LocationImportDialog` |
| `login`, `sign-out` | Login screen, sidebar sign-out |
| `notifications`, `notifications/[id]`, `notifications/[id]/retry`, `notifications/dispatch` | `NotificationsManager`, `BroadcastRow` |
| `polls`, `polls/[id]`, `polls/[id]/close` | `PollsList`, `PollForm` |
| `qa/answer`, `questions/[id]`, `questions/bulk` | `QaManager`, `QuestionsQueue` |
| `reports/[id]`, `reports/bulk` | `ReportsQueue` |
| `reviews/[id]`, `reviews/bulk` | `ReviewsQueue` |
| `subscription-plans/[id]`, `subscriptions`, `subscriptions/[id]` | `SubscriptionsManager` |
| `test-catalog` | Inline “add test” form in `HospitalForm` only (AUD-05) |

**Cross-cutting API concern:** route/UI pairing exists, but a large set of JSON Route Handlers still call redirect-based `requireRole()` instead of `requireRoleApi()`. This is a behaviour defect, not an orphan route; see AUD-01.

### 0.3 Data-table management coverage

The database type map in `packages/database/types.ts` includes the following principal operator-facing tables. The mapping below focuses on content and operational entities rather than user-owned or internal infrastructure records.

| Data table(s) | Admin surface | Assessment |
|---|---|---|
| `doctors`, `chambers`, `doctor_hospital_links` | Doctors list/form and chamber editor | Present |
| `hospitals` | Hospitals list/form | Present |
| `categories` | Categories manager | Present |
| `locations` | Locations tree and CSV import | Present |
| `ambulance_services` | Ambulance manager | Present; capped list, AUD-03 |
| `blood_donors` | Blood donor tab | Present; search/filter/pagination |
| `blood_bank_inventory` | Blood bank stock tab | Present; not a missing UI |
| `articles` | Articles list/form | Present |
| `questions`, `answers`, `reviews`, `data_reports` | Moderation queues and official Q&A manager | Present |
| `polls`, `poll_options`, `poll_votes` | Poll manager and results | Present |
| `leads` | Leads manager | Present |
| `custom_pages` | Custom page list/builder/menu manager | Present |
| `app_settings` | Settings and God-mode controls | Present |
| `admin_users`, `audit_logs` | Admin users and audit log | Present |
| `ads`, `analytics_events` | Ads manager, analytics dashboard | Present; reporting sample cap, AUD-06 |
| `notifications`, `push_subscriptions` | Broadcast/personal logs and device counts | Present; history capped, AUD-03 |
| `push_deliveries` | `push_delivery_summary` RPC in Notifications page | Summary report present; no raw endpoint/key exposure observed |
| `subscription_plans`, `subscriptions` | Subscription plan and entity assignment manager | Present; history capped, AUD-03 |
| `agent_actions`, `agent_grants`, `agent_suggestions`, `agent_tokens`, `agent_usage` | Agent page/access panels | Present; separate MCP gaps already tracked in #135–#137 |
| `test_catalog` | Inline create-only control in HospitalForm | Partial maintenance only; AUD-05 |
| `symptoms`, `symptom_categories` | No admin page, editor, or admin API route | Missing; AUD-02 |
| `page_submissions` | Submission count used for page delete warning; no inbox | Already tracked by #118; not re-reported |

Tables such as user favorites, notification reads, question upvotes, rate-limit events and OAuth lifecycle records are user-owned or internal/system data; they were not treated as missing CRUD screens simply because the admin UI does not edit them.

### 0.4 Common UI/control audit

The inspected manager components generally wire their primary actions: create/edit/delete, moderation decisions, exports, filters or tabs. Destructive actions in the inspected entity and moderation flows commonly use the shared `ConfirmDialog`; async forms commonly disable their primary save button while busy and call `router.refresh()` after successful writes. The confirmed issues below are systemic gaps rather than a claim that every visible control has been runtime-tested.

## Phase 1 — section review

| Section | Static inspection outcome |
|---|---|
| Dashboard home | Counts and recent activity exist; query errors are converted to zero/empty values (AUD-04). |
| Doctors | Search, status/category/location filters, pagination, bulk actions, create/edit and delete confirmation exist. Mutation endpoints affected by AUD-01. |
| Hospitals | List and form cover core hospital fields, chambers/links and test/service assignment. Test catalog workflow is partial (AUD-05); mutation endpoints affected by AUD-01. |
| Ambulance | CRUD and delete confirmation exist. The list has a 200-row cap without pagination/filtering (AUD-03); load errors are not surfaced (AUD-04); endpoints affected by AUD-01. |
| Blood — donors | Search, group/location filters and pagination are present; manual add/edit/status/delete flows exist. |
| Blood — inventory | Inventory tab and API are present. The hospital selector data is limited to 100 hospitals; verify whether this cap is acceptable as the blood-bank set grows. |
| Categories | Manager supports category maintenance/reordering; no additional verified blocker identified in this static pass. |
| Locations | Tree, search, parent/child editing, delete confirmation and CSV import exist. Initial tree query has a 10,000-row ceiling; monitor if the dataset approaches it. |
| Articles | Search, pagination, create/edit and delete confirmation exist. |
| Polls | Create/edit, close and delete flows exist; list is capped at 100 without pagination (AUD-03). |
| Moderation — reviews/Q&A/answers/reports | Separate queues and decision flows exist; each inspected list is capped at 100 without pagination and several query errors are ignored (AUD-03, AUD-04). |
| Leads | Search/status filters, pagination and CSV export exist. |
| Subscriptions | Plan management, entity lookup/assignment and cancellation exist; subscription list is capped at 100 without pagination and read errors are ignored (AUD-03, AUD-04). |
| Ads | Create/edit/delete manager exists; list is capped at 100 without pagination and read errors are ignored (AUD-03, AUD-04). |
| Notifications | Broadcast now/draft/schedule, manual due dispatch, retry controls, personal logs, device counts and delivery summaries exist. Broadcast/personal lists are capped at 100 without pagination; read errors are ignored (AUD-03, AUD-04). |
| Custom pages | Page builder, menu controls and submissions count for delete warning exist. Page list is capped at 200 without pagination (AUD-03); the missing submissions inbox is known issue #118. |
| God-mode settings | Flags, footer, homepage, menu and theme destinations/pages are present; no additional verified blocker identified in this static pass. |
| Analytics | Range selectors and CSV exports exist; derived charts/rankings sample at most 5,000 rows (AUD-06). |
| Audit log | Search/filter and pagination are present; detail rows can be expanded. |
| Admin users | Create/edit and reversible active/inactive control exist; suspension uses confirmation. |
| Agent/MCP | Approval queue and access/token controls exist; MCP operation coverage findings are already tracked in #135–#137. |

## Findings

### AUD-01 — Redirect-based role guards in API routes can produce false-success UI

**Priority:** P1  
**Type:** broken / reliability  
**Confidence:** verified

**What was found:** `requireRole()` is designed for Server Components and redirects unauthorized sessions to the login page. Browser `fetch()` follows that redirect and can receive the login page with HTTP 200, so callers that rely on `res.ok` may show a success toast even though the write did not execute. The helper’s own comment documents this exact failure mode and says `requireRoleApi()` was scoped to only the blood-donor/inventory paths. A source scan confirms other Route Handlers still call `requireRole()`.

**Evidence:**
- `apps/admin/src/lib/supabase/auth-verify.ts:138-150` — redirect-based `requireRole()`.
- `apps/admin/src/lib/supabase/auth-verify.ts:153-167` — comment describing redirect-followed-by-200 false success and the scope of the API-safe helper.
- `apps/admin/src/lib/supabase/auth-verify.ts:169-220` — `requireRoleApi()` returns JSON 401/403.
- `apps/admin/src/app/api/admin/doctors/bulk/route.ts:26-29` — POST handler uses `requireRole()`; caller checks `!res.ok` in `apps/admin/src/components/doctors/DoctorsTable.tsx:129-145`.
- `apps/admin/src/app/api/admin/ambulance/route.ts:11-14` — POST handler uses `requireRole()`.
- `apps/admin/src/app/api/admin/notifications/route.ts:19-22` — POST handler uses `requireRole()`; caller checks `res.ok` in `apps/admin/src/components/notifications/NotificationsManager.tsx:32-56`.
- `apps/admin/src/app/api/admin/test-catalog/route.ts:18-21` — POST handler uses `requireRole()`; caller checks `res.ok` in `apps/admin/src/components/hospitals/HospitalForm.tsx:119-135`.

**Why it matters:** an editor, moderator or otherwise unauthorized operator can be told that an action succeeded even though it was rejected. It is especially dangerous for verification, publishing, scheduling and other operator writes because the UI feedback is not trustworthy.

**Expected result:** every JSON Route Handler uses an API-safe gate that returns an explicit 401/403 JSON response; Server Components retain redirect-based gates. Clients display an error and do not show success on denied operations.

**Acceptance criteria:**
- Replace redirect-based `requireRole()` in all applicable `app/api/**/route.ts` handlers with `requireRoleApi()` (or an equivalent non-redirecting API guard).
- Add regression tests for unauthenticated and insufficient-role requests to representative GET/POST/PATCH/DELETE handlers.
- Confirm fetch callers receive non-2xx JSON on denial and never display a success toast.

### AUD-02 — Symptoms library has no admin management surface

**Priority:** P1  
**Type:** missing  
**Confidence:** verified

**What was found:** the user app serves an active, ordered Symptoms list and symptom detail pages from the `symptoms` and `symptom_categories` tables, but the admin app has no Symptoms dashboard page, manager component or `/api/admin/symptoms` route family. The only way to maintain these user-facing records is outside the admin UI.

**Evidence:**
- `apps/web/src/app/(main)/symptoms/page.tsx:8-11,21-29` — Symptoms list is explicitly described as admin-managed and reads the symptom set.
- `apps/web/src/lib/queries/symptom-list.ts:22-38` — reads active `symptoms`, including linked `symptom_categories`.
- `apps/web/src/lib/queries/symptom-detail.ts:17-34` — reads active symptom detail content.
- `packages/database/types.ts:2273-2308` — `symptom_categories` table type.
- `packages/database/types.ts:2309-2356` — `symptoms` fields include localized title/description/causes/when-to-see-doctor, cover image, active/emergency flags and display order.
- Recursive `apps/admin/src/app/(dashboard)/**` and `apps/admin/src/app/api/admin/**` inventory — no Symptoms page or API route; `nav-config.ts` has no Symptoms item.

**Why it matters:** an operator cannot create, correct, deactivate, reorder or maintain the category relationships for health guidance displayed to users without direct database access or an out-of-band process.

**Expected result:** a dedicated, permission-gated Symptoms manager supports localized content, slug, cover image, active/emergency status, display order and linked specialties/categories.

**Acceptance criteria:**
- Add Symptoms list/create/edit/deactivate management under the admin dashboard.
- Manage `symptom_categories` relationships and order from the editor.
- Validate localized content and slug server-side; audit all writes.
- Show explicit loading, empty, success and error states.

### AUD-03 — Capped operator lists hide older records

**Priority:** P2  
**Type:** missing / scalability  
**Confidence:** verified

**What was found:** multiple operator lists fetch only a fixed number of rows and their UI has no corresponding pagination. Records older than that cap are not reachable from the manager.

**Evidence:**
- `apps/admin/src/app/(dashboard)/ambulance/page.tsx:8-13` — ambulance list uses `.limit(200)`; `AmbulanceManager` renders a `DataTable` without pagination.
- `apps/admin/src/app/(dashboard)/ads/page.tsx:7-10` — ads list uses `.limit(100)`; `AdsManager` has no pagination.
- `apps/admin/src/app/(dashboard)/notifications/page.tsx:8-16` — broadcast and personal logs each use `.limit(100)`; `NotificationsManager` has no pagination.
- `apps/admin/src/app/(dashboard)/subscriptions/page.tsx:7-15` — subscriptions use `.limit(100)`; `SubscriptionsManager` has no pagination.
- `apps/admin/src/app/(dashboard)/moderation/qa/page.tsx:27-37`, `moderation/reviews/page.tsx:20-42`, `moderation/reports/page.tsx:20-42`, `moderation/answers/page.tsx:20-42` — moderation queues use `.limit(100)` without pagination controls.
- `apps/admin/src/app/(dashboard)/pages/page.tsx:10-16` and `polls/page.tsx` list query — fixed caps without pagination.

**Why it matters:** once an operator-facing dataset exceeds the cap, the UI silently hides older records. This blocks support, moderation, reconciliation and cleanup tasks at scale.

**Expected result:** server-side pagination with total counts and stable ordering for every capped operational list; search/filter where operators need to locate specific records.

**Acceptance criteria:**
- Replace fixed first-page-only fetches on the cited screens with bounded `.range()` pagination and exact/appropriate counts.
- Add previous/next or page controls and preserve filter state in the URL.
- Ensure empty states are distinct from “more records exist on later pages”.

### AUD-04 — Read failures can masquerade as empty or all-clear states

**Priority:** P2  
**Type:** reliability / UX  
**Confidence:** verified

**What was found:** several Server Components destructure only `data`, ignore Supabase `error`, then pass `data ?? []` or `count ?? 0` to the UI. The dashboard can therefore display zero pending work or its “all up to date” message after a query failure; list screens can look genuinely empty when the read failed.

**Evidence:**
- `apps/admin/src/app/(dashboard)/page.tsx:30-60` — multiple reads are followed by `count ?? 0` and `data ?? []`, without checking result errors.
- `apps/admin/src/app/(dashboard)/ads/page.tsx:7-10,26-38` — ad query error is not handled; missing data becomes an empty array.
- `apps/admin/src/app/(dashboard)/ambulance/page.tsx:11-13,28-35` — read errors are ignored and empty arrays are passed to the manager.
- `apps/admin/src/app/(dashboard)/notifications/page.tsx:13-23,47` — broadcast/personal and delivery-summary query errors are ignored.
- `apps/admin/src/app/(dashboard)/subscriptions/page.tsx:12-15,36-47` — plans/subscription read errors are ignored.
- `apps/admin/src/app/(dashboard)/moderation/qa/page.tsx:27-37`, `moderation/reviews/page.tsx` and `moderation/reports/page.tsx` — queue reads are converted to empty arrays when data is null.

**Why it matters:** an operator can miss a pending review, report, lead or notification and assume there is nothing to do. A false all-clear is worse than a visible failure.

**Expected result:** data loading failures show a visible retryable error state and are never rendered as a successful empty result or zero count.

**Acceptance criteria:**
- Check and handle `error` for each admin list/count/report query.
- Preserve a real empty state only when the query succeeds and returns no rows.
- Dashboard attention cards must distinguish “zero pending” from “could not load”.
- Add tests for query failure and empty-success states in shared loader/presentation logic where practical.

### AUD-05 — Test catalog is create-only inline and lacks an audit entry

**Priority:** P2  
**Type:** missing / auditability  
**Confidence:** verified

**What was found:** `test_catalog` is used by the user-facing Lab Tests search and Hospital services editor. Admin can search active tests and add a new key inline from HospitalForm, but there is no list/details maintenance page or API for editing/deactivating entries, aliases, category, popularity or display order. The create API inserts a record without calling `writeAudit()`.

**Evidence:**
- `apps/admin/src/components/hospitals/HospitalForm.tsx:91-107,119-135,281-309` — local test search and inline POST-only creation.
- `apps/admin/src/app/api/admin/test-catalog/route.ts:14-42` — only POST is implemented; no `writeAudit()` call.
- `apps/admin/src/app/(dashboard)/hospitals/new/page.tsx:10-13` — reads only active catalog keys and names, capped at 200.
- `apps/web/src/lib/queries/test-search.ts:56-63` — public search reads active catalog labels, canonical key and aliases.
- `apps/web/src/lib/queries/test-search.ts:119-131` — popular chips depend on `is_popular` and `display_order`.
- `packages/database/types.ts:2357-2395` — catalog also stores aliases, category, `is_active`, `is_popular` and `display_order`.

**Why it matters:** mistakes in test names/aliases cannot be corrected or retired through admin, and catalog creation cannot be attributed through the audit log. Popular-test selection/order cannot be curated from the admin UI.

**Expected result:** a dedicated Test Catalog manager provides safe create/edit/activate/deactivate, aliases/category, popular toggle and ordering, with an audit record for every write. The inline hospital-form add can remain as a convenience.

**Acceptance criteria:**
- Add a searchable catalog list and edit workflow.
- Expose all operator-relevant catalog fields, including localized names, aliases, category, active/popular flags and display order.
- Add server-side validation and writeAudit records for create/update/deactivate.
- Keep HospitalForm's inline create in sync with the canonical manager workflow.

### AUD-06 — Analytics visualizations sample at most 5,000 events

**Priority:** P2  
**Type:** accuracy / scalability  
**Confidence:** verified

**What was found:** analytics summary cards use exact count queries, but daily traffic, doctor ranking, search ranking and location ranking are derived from event queries capped at 5,000 rows. On a busy 90-day window, those visualizations can undercount or rank from only a partial sample.

**Evidence:**
- `apps/admin/src/app/(dashboard)/analytics/page.tsx:28-42` — daily event query uses `.limit(5000)`.
- `analytics/page.tsx:48-57` — doctor views query uses `.limit(5000)`.
- `analytics/page.tsx:63-67` — search event query uses `.limit(5000)`.
- `analytics/page.tsx:73-78` — location event query uses `.limit(5000)`.
- `apps/admin/src/components/analytics/AnalyticsDashboard.tsx:83,98,113` — exports are produced from the same derived top lists.

**Why it matters:** operators may make prioritization or marketing decisions from incomplete figures while the headline totals suggest a complete reporting window.

**Expected result:** compute exact grouped aggregates in SQL/RPC/materialized reporting tables, or use fully paginated aggregation that cannot silently truncate the selected period.

**Acceptance criteria:**
- Remove arbitrary first-5,000-row caps from period aggregates.
- Keep the 7d/30d/90d views and CSV exports consistent with exact grouped totals.
- Add a test or fixture with more than 5,000 events proving totals and rankings remain correct.

## Suggested fix order

1. **AUD-01 (P1):** fix API authorization responses first; this affects trust in all operator writes.
2. **AUD-02 (P1):** add Symptoms management so the public health-guidance dataset can be maintained by operators.
3. **AUD-04 (P2):** make query failures visible; prevents false all-clear states while other changes are being rolled out.
4. **AUD-03 (P2):** paginate capped operational lists and moderation queues.
5. **AUD-05 (P2):** complete Test Catalog maintenance and add audit records.
6. **AUD-06 (P2):** move analytics aggregation out of 5,000-row client-side samples.

## Already tracked / deliberately not re-reported

- `page_submissions` admin inbox: issue #118 is already in progress.
- MCP coverage for `test_catalog` and other agent operations: issues #135–#137 and `docs/agent-mcp-coverage.md`.
- Answers moderation implementation: #130.

## Audit limitations

This is a **static code audit**, not a runtime or visual test. No authenticated admin browser session, fresh screenshot run, live database inspection or production-data verification was available in this task. Source reading can establish route wiring, query caps, missing code paths and error handling, but cannot prove actual click behaviour, deployed rendering, runtime database responses, dataset size/accuracy or whether a given feature works against current live data. Findings marked verified mean the cited source condition is present, not that every downstream runtime effect has been reproduced.
