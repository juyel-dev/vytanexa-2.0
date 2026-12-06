# ADR-0001: OAuth 2.1 for the remote MCP endpoint

**Status:** Accepted · **Date:** 2026-11-24 · **Deciders:** Juyel (owner)

## Context
`/api/mcp` (Streamable HTTP) authenticates with static `vtx_agent_…` bearer tokens. Claude.ai, Desktop and mobile
cannot send a static header on a normal plan: their custom connectors speak **OAuth 2.0/2.1 only** (the
`static_headers` option is a beta for a limited set of organizations). To let the admin operate through Claude.ai we
need an authorization server that fits the MCP authorization spec and Claude's client:

- `401` + `WWW-Authenticate: Bearer resource_metadata=…` is required to start sign-in; RFC 9728 metadata `resource`
  must equal the MCP URL exactly; Claude uses only the first `authorization_servers` entry.
- RFC 8414 metadata; PKCE **S256** on every request, advertised in `code_challenge_methods_supported`.
- Client identity via DCR (RFC 7591) or Client ID Metadata Documents; Claude uses CIMD only when metadata advertises
  `client_id_metadata_document_supported: true` **and** `none` in `token_endpoint_auth_methods_supported`, else DCR.
- Hosted callback is exactly `https://claude.ai/api/mcp/auth_callback`; Claude Code uses loopback redirects on any port.
- Token endpoint accepts `application/x-www-form-urlencoded`; `invalid_grant` for dead refresh tokens; public-client
  refresh tokens must rotate; discovery/register/token must answer within 10 s; `resource` (RFC 8707) on both requests;
  audience validation is mandatory; tokens never in the query string; `iss` in the authorization response (RFC 9207).

Constraints: solo operator, zero-cost infra (Vercel + Supabase already in place), existing guard stack
(`agent_tokens` scopes/caps/expiry/revoke, per-operation `agent_grants`, approval queue, audit with `actor_type='agent'`).

## Decision
Build a **minimal in-app OAuth 2.1 authorization server** in `apps/admin`, same origin as the resource, and map every
consent to **one `agent_tokens` row**, so all existing controls apply unchanged.

- **Registration:** DCR for *public* clients only (`token_endpoint_auth_method=none`). Redirect URIs must be
  `https` or loopback; exact match at authorize time (loopback port-agnostic, RFC 8252). An env allowlist narrows
  accepted redirect hosts (default: `claude.ai` callback + loopback). Soft cap on registrations per hour + purge of
  unused clients. CIMD deferred (needs SSRF-hardened fetching; Claude falls back to DCR without it).
- **Flow:** `/oauth/authorize` validates and stores an auth request (10 min, single use, bound to a nonce) → consent
  page `/oauth/consent` (**super_admin session only**, same as creating tokens) → code (60 s, single use, PKCE S256,
  bound to client, redirect_uri, resource) → `/oauth/token` (code and refresh grants) → `/oauth/revoke` (RFC 7009).
- **Consent:** shows client name (escaped, untrusted), redirect **host**, requested scopes as checkboxes (can only be
  narrowed), and that approval creates a revocable connection with approval-gated operations by default.
  `frame-ancestors 'none'`; POST requires same-origin + nonce.
- **Tokens:** opaque 256-bit random, only sha256 stored. Access 1 h; refresh 30 d, **rotated on every use**, reuse of a
  rotated refresh token or code replay **revokes the whole grant**. Grant lifetime is capped at 90 days (re-consent).
- **Identity/authorization:** grant = `agent_tokens` row (`name = "OAuth: <client>"`, scopes = consented subset,
  `daily_action_cap` default 200). Operation grants default to *approve*, so a connected Claude can propose and a human
  approves. Revoking in Agent Access (existing UI) kills the connection immediately: OAuth tokens are resolved through
  the `agent_tokens` row on every request.
- **Audience binding:** OAuth access tokens are valid **only** for the MCP resource and only through `/api/mcp`; the
  in-process dispatcher marks its internal requests, and `requireAgent` rejects OAuth tokens on any other request
  (so a token can't be replayed against `/api/agent/*` directly). `resource` must equal the canonical MCP URL.
- **Kill switch:** `AGENT_API_ENABLED` also disables every OAuth endpoint and discovery document.
- **Testability:** protocol logic lives in pure modules behind an `OAuthStore` interface (in-memory store in tests,
  Supabase store in prod), so the full flow is covered by `node --test` in CI without a database.

## Options considered
| | A. In-app AS (chosen) | B. Supabase Auth OAuth server | C. External IdP (Auth0/WorkOS/Stytch) |
|---|---|---|---|
| Fit with scopes/grants/revoke | Native: grant = agent token | Issues *user* JWTs; our scopes, caps, per-op grants would need a side mapping | Same side mapping |
| Cost / vendors | $0, none new | $0 but beta feature, coupling to Auth config | Recurring cost + new vendor |
| Control of Claude quirks (CIMD/DCR, 10 s limits) | Full | Limited | Vendor-dependent |
| Effort / risk | Highest effort; security-critical code we own | Low effort, awkward mapping | Medium, ongoing cost |

A is chosen because the product requirement is *agent identity with our own guards*, not user login; the surface is
small (5 endpoints) and fully testable. Risk is mitigated by the threat model below, pure-module tests, and review.

## Threat model (abridged)
| Threat | Mitigation |
|---|---|
| Rogue DCR client phishes the admin | Consent shows client name + redirect host; redirect allowlist; only super_admin; nothing issued without explicit approval |
| Code interception/injection | PKCE S256 mandatory; code single-use, 60 s, bound to client+redirect+resource |
| Open redirect | Exact redirect match against registered URIs; invalid client/redirect → error page, never a redirect |
| Mix-up | `iss` returned; metadata advertises `authorization_response_iss_parameter_supported` |
| Token theft/leak | Hashed storage, 1 h access, rotating refresh with reuse detection, `Cache-Control: no-store`, never logged or in URLs |
| Confused deputy / token passthrough | Audience (`resource`) binding; OAuth tokens rejected outside `/api/mcp`; no upstream tokens |
| Clickjacking / CSRF on consent | `frame-ancestors 'none'`, same-origin check, per-request nonce, single-use request |
| DCR / token endpoint abuse | Soft caps, purge of unused rows, short TTLs, recommend Vercel WAF rate limit |
| Compromised connection | Revoke in Agent Access (existing) or `/oauth/revoke`; caps and approval gates bound the blast radius |

## Consequences
- Easier: Claude.ai/Desktop/mobile/Claude Code connect with a URL; one revoke switch; all audit/limits reused.
- Harder: we maintain security-sensitive protocol code; Claude-specific behaviours must be re-checked on spec changes.
- Revisit: CIMD support; per-client trust tiers; sender-constrained tokens (DPoP) if risk grows; Vercel WAF rules.

## Delivery plan (small PRs)
1. This ADR + schema (`oauth_*` tables, pgTAP lockdown/constraint/cascade tests).
2. Pure protocol core (`oauth-core`, `oauth-service`, in-memory store) + exhaustive tests.
3. Endpoints, discovery, consent page, Supabase store, `requireAgent`/`/api/mcp` integration, purge in cron.
4. End-to-end test with the MCP client OAuth flow, README/runbook, login `next` sanitising.
