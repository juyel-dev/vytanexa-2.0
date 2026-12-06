# Agent access: modes, scopes and what is (and is not) a security boundary

**Security boundary = the token.** A static or OAuth token carries *scopes* (`read`, `moderate`, `propose`) and per-operation grants (`allow` / `approve` / `deny`). Every `/api/agent/*` route checks these server-side (`requireAgent`). Nothing else is a boundary.

| Thing | What it is | Enforced where |
|---|---|---|
| Scope `read` | Query data, list pending | Server, every route |
| Scope `moderate` | Approve/reject/resolve reviews, community questions, reports via `/api/agent/decide` (dry run by default; `dry_run:false` applies). Not gated per operation: if you issue a token with `moderate`, it may moderate. | Server |
| Scope `propose` | Propose admin operations; each follows its grant: `allow` runs, `approve` queues for a human, `deny` refuses | Server |
| MCP `?mode=full` | All tools the token's scopes allow | Tool surface only |
| MCP `?mode=shadow` | Hides apply tools so an agent only previews/suggests | **Tool surface only** (convenience). A token with `moderate` can still call `/api/agent/decide` directly. For a hard guarantee, issue the token **without** the `moderate` scope. |
| MCP `?mode=read_only` | Only read tools | Tool surface; hard guarantee = token with only `read` |
| `user_confirmed` on `apply_decision` | Instruction to the model to ask a human first | **Model contract only.** The server cannot prove a human confirmed (an agent that can call the API can also read any server-issued challenge). Real human gating = the approval queue (`approve` grants). |
| Read-only preset | Sets every operation grant to `deny`; it does not remove the `moderate` scope | Token policy |

Audit: agent mutations write an `audit_logs` row best-effort (a failed audit must not undo a committed change). `/api/agent/decide` now returns `audit_logged: false` and logs `[audit] insert failed` when the row could not be written, so it is detectable. Atomic mutation+audit is a possible later hardening.

Pagination: `/api/agent/pending` cursors are `created_at|id` (stable with equal timestamps); a bare timestamp from older clients is still accepted.

OAuth retention (revoked/expired tokens, grants, connection history) is **not yet decided**: it needs an owner policy, kept separate from audit-log retention.

## Retention of ended connections

The daily cron (`purgeOAuth`) deletes OAuth-linked agent tokens that were revoked or expired more than **90 days** ago
(`CONNECTION_RETENTION_DAYS`). Their grants, usage rows and suggestions cascade. Tokens that still have `agent_actions`
rows are kept (FK is RESTRICT; action history matters), and `audit_logs` are never deleted (FK is SET NULL).
Agent moderation is intentionally NOT routed through the approval queue (owner decision).

## Connection labels

Agent Access shows connected-at, last-used, scopes, expiry/revocation and the OAuth client-id suffix. The client id is
chosen by the connecting app and is **not** a verified identity. The label is editable (`PUT /api/admin/agent/tokens`,
super_admin, audited); OAuth connections keep their `OAuth:` prefix.
