# Admin routes vs MCP coverage (audit for #132)

Date: 2026-12-01. Method: every `apps/admin/src/app/api/admin/**/route.ts` and every dashboard page was compared with
`lib/agent-operations.ts` (`OPERATIONS`), `lib/agent-query.ts` (`ENTITIES`) and the `/api/agent/*` moderation routes.
Principle: least privilege. Parity is not a goal; every addition below keeps server-side validation, the approve-by-default
grant mode, daily caps and audit.

Legend: **S** supported, **X** intentionally excluded, **G** genuine gap.

## Writes (`/api/admin/*`)

| Admin route | MCP path | Status | Note |
|---|---|---|---|
| doctors, doctors/[id], doctors/bulk | `doctors.*` | S | verification only via `doctors.bulk` (high) |
| hospitals, hospitals/[id] | `hospitals.*` | S | `set_verification` is a separate high op |
| categories (+[id], reorder), locations (+[id], import) | `categories.*`, `locations.*` | S | |
| ambulance, ambulance/[id] | `ambulance.*` | S | |
| blood-donors, blood-donors/[id] | `blood_donors.*` | S | high tier (personal data); query never selects name/phone |
| articles, articles/[id] | `articles.*` | S | |
| polls, polls/[id], polls/[id]/close | `polls.*` | S | |
| custom-pages (+[id], menu) | `custom_pages.*` | S | menu is critical |
| qa/answer | `qa.answer` | S | official doctor answer, not community moderation |
| notifications (create) | `notifications.send` | S | high, not undoable once pushed |
| leads/[id] | `leads.set_status` | S | |
| ads, ads/[id] | `ads.*` | S | high |
| subscription-plans/[id], subscriptions (+[id]) | `subscription_plans.update`, `subscriptions.*` | S | critical, super_admin approval |
| app-settings/{flags,general,homepage,footer,theme} | `settings.*` | S | critical |
| reviews/bulk, questions/bulk, reports/bulk, answers/bulk | `/api/agent/decide` (dry-run first) | S | answers added in #128 |
| questions/[id], reports/[id] (single PATCH) | `/api/agent/decide` | S | same effect as bulk with one id |
| admins, admins/[id] | none | X | accounts and roles; an agent must never grant access |
| agent/tokens, agent/grants, agent/grants/preset, agent/actions/[id]/decide | none | X | an agent must not govern its own permissions or approve its own actions |
| login, sign-out | none | X | human session only |
| entity-search | `query_data` | X | internal UI helper; `query_data` covers it |
| notifications/dispatch | none | X | manual trigger of the scheduled push job; the daily cron already dispatches, so an agent trigger adds site-wide push risk for no gain |
| blood-inventory | `blood_inventory.update` | S | hospital blood-bank stock (no personal data). high tier: wrong stock misleads people in an emergency. Atomic upsert, 1-8 distinct groups, stamps `reported_at` |
| test-catalog (create) | `test_catalog.create` | S | adds a lab test (permanent `canonical_key`, audited since #143). Standard tier; no edit/retire for agents |
| notifications/[id] (edit/schedule) | `notifications.update` | S | high tier; unpushed, non-personal notifications only (refused when proposed); `action` (publish_now/expire_now) is not accepted |
| notifications/[id]/retry | `notifications.retry_push` | S | high tier; retries failed push deliveries, capped at 3 attempts per device with a 5 minute cooldown |
| reviews/[id] `admin_reply` | `reviews.reply` | S | the public reply under a review; body limited to `admin_reply` (`status`/`reason` forbidden, moderation stays in `/api/agent/decide`). high tier. An agent can only reply to an APPROVED, non-deleted review (409 otherwise); clearing a reply is always allowed |

## Reads (`query_data` entities and moderation lists)

| Data (dashboard page) | MCP read | Status | Note |
|---|---|---|---|
| doctors, hospitals, categories, locations, articles, polls, ads, ambulance, custom_pages, subscription_plans, subscriptions, leads, blood_donors, notifications, audit_logs, app_settings | `query_data` entities | S | personal columns omitted by design |
| pending reviews / questions / answers / reports | `list_pending`, `get_pending_counts` | S | |
| approved or rejected history of reviews, questions, answers | none | X | public content is already readable on the web app; agents only need the queue |
| blood_bank_inventory | `query_data` entity | S | `id, hospital_id, blood_group, stock_level, reported_at`; includes rows older than 48h that the public RLS hides, so compare `reported_at` |
| test_catalog | `query_data` entity | S | `id, canonical_key, name_translations, aliases, category, is_active, is_popular, display_order`; includes inactive tests |
| analytics page | `get_analytics_summary` tool (GET /api/agent/analytics) | S (aggregate only) | events per UTC day, top doctors and locations by public name; no search text, no raw `analytics_events` rows |
| push device overview, delivery report (notifications page) | none | X | operational detail with device tokens nearby; human only |
| page_submissions (report, support, partner forms) | none | X for now | free-text from the public, may hold phone numbers. Human inbox first (#118), then reconsider a redacted agent read |

## Recommended follow-ups (ordered)

1. ~~`blood_inventory.update` operation (high) plus a `blood_bank_inventory` read entity.~~ Done (#135).
2. ~~`reviews.reply` operation (high), body limited to `admin_reply`, `status` forbidden.~~ Done (#136).
3. ~~`test_catalog` read entity plus `test_catalog.create` (standard).~~ Done (#137).
4. ~~`notifications.update` (high) for unsent notifications only.~~ Done.
5. ~~Aggregate-only analytics read~~ Done as the `get_analytics_summary` tool (no search text).
6. ~~`notifications.retry_push` (high)~~ Done.

Each item is a small PR: an `op({...})` entry in `agent-operations.ts` pointing at the existing handler (no new write path), or an
`ENTITIES` entry with an explicit column list, plus a test in `agent-policy.test.ts` style. No migration is required.
