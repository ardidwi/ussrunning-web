# Resend delivery observability — implementation design

Date: 2026-12-08 | Status: proposal only | Priority: P1 after P0b acceptance
Owner: Claude Code for integration, gates and merge. Audit agent: design only.

## 1. Evidence and boundary

On main, lib/email/service.ts, lib/email/outbox.ts and lib/notifications/notification-job-repository.ts persist the Resend API's returned ID in notification_deliveries.provider_message_id. Internal status=sent represents provider acceptance, not inbox delivery. The outbox has quota reservation, retry/deferral and claim semantics; do not change these in the webhook receiver. The verification outbox currently constructs a per-attempt idempotency key and refreshes the proof when draining. An ambiguous provider timeout or a database write failure can leave a real message without a persisted provider ID. A webhook may arrive before that ID is written. A later attempt may overwrite the single ID. Never resolve this by matching an email address or by resending from the webhook.

Read-only sources: lib/email/{service,outbox,providers/resend}.ts, lib/notifications/notification-job-repository.ts, docs/HARDENING-OPERATIONS.md. P0b is active: re-read merged sources and schema before implementation.

## 2. Architecture and scope

Resend -> POST /api/webhooks/resend -> bounded raw UTF-8 body -> signature verification -> normalized event -> atomic durable receipt -> asynchronous reconciliation/projection -> permission-gated read-only admin metrics.

Keep the existing outbox authoritative for sending and quotas. Transport outcome is a separate observational state. Never provision or activate an account, consume/rotate verification proof, issue passes, change roles, automatically resend, change suppression lists or trigger any email from webhook ingestion. Do not subscribe to open/click/inbound/contact events. Password reset email sent directly by the auth provider is outside coverage unless it is explicitly mapped by the owner.

## 3. Ingress contract

- Node runtime, POST only; no member session required. Authentication is the signing secret, not an API key in a URL, IP allowlist or shared cron secret.
- Configure RESEND_WEBHOOK_SECRET separately for each environment. Missing config -> 503, no writes. Verify signing secret using pinned Resend SDK webhooks.verify({ payload, headers: { id, timestamp, signature }, webhookSecret }); check actual 6.13.0 API locally. No home-grown HMAC implementation. Ensure verification rejects stale/future timestamps and malformed headers; test SDK clock tolerance and retries/replays.
- Require bounded body (proposed 64 KiB, confirm test fixtures/provider maximum), streaming read with limit even without Content-Length. Reject invalid UTF-8, non-JSON media type, absent or malformed Svix headers. Do not parse/re-stringify before verification.
- Only after signature validation: parse/validate supported event name, top-level created_at (event occurrence, not data.created_at), data.email_id, single-recipient shape for this application. Bound identifiers and timestamps. Do not persist or log recipients, subjects, message bodies, raw signatures, SMTP diagnostic text or raw payload.
- Subscribe to email.sent, email.delivered, email.delivery_delayed, email.bounced, email.failed, email.complained, email.suppressed.
- HTTP 200 only after committed receipt or known duplicate; verified irrelevant events can be acknowledged and ignored. Malformed payload/signature -> 400; oversized -> 413; wrong method -> 405; unavailable DB -> 503. No echo of payload or signature. Cache-Control: no-store. Response is generic. A durable receipt may be acknowledged before reconciliation, never before persistence.
- Resend automatically retries delivery and allows manual replay, so idempotency is mandatory. No assumption about arrival order.

## 4. Persistence and correlation (proposed, no migration reserved)

A. uss.email_delivery_events
  receipt_id UUID PK; provider (resend); provider_event_id (verified svix-id);
  provider_email_id (data.email_id); event_type constrained to supported list;
  occurred_at timestamptz; received_at timestamptz;
  nullable matched_attempt_id; reconciliation_state (pending/matched/conflict/unmatched);
  optional normalized_payload_digest (digest only of safe normalized fields);
  UNIQUE(provider, provider_event_id).
  Index pending receipts by provider_email_id and received_at, matched events by attempt and occurrence.
  Duplicate same ID and same normalized facts -> no-op. Same ID with different normalized facts -> no mutation, sanitized alert and quarantine for operator inspection. Signed replays with a different receipt ID must still be harmless to projection.

B. uss.email_provider_attempts
  attempt_id UUID PK; delivery_id FK to notification_deliveries; attempt generation;
  provider; nullable provider_email_id; created_at; accepted_at; state of correlation;
  unique partial index on (provider, provider_email_id) when non-null.
  Keep past provider IDs immutable; one intent may have several attempts. Enforce consistency between attempt ID and parent delivery. Backfill only unambiguous existing provider IDs; report duplicates before introducing uniqueness. Reconcile only provider IDs with exactly one known mapping.
  IMPORTANT: data.email_id is the Resend API ID, not data.message_id (RFC email Message-ID). Do not substitute one for the other.

C. For P0b owner review: allocate opaque attempt_id before an outbound request, then optionally send it as a Resend tag (confirm webhook availability in pinned SDK and actual test payload). A valid tag can help reconcile acceptance-before-write, but only if it refers to an already-existing attempt, matches provider and environment, and does not conflict with a mapped provider ID. Never use supplied account IDs, recipient or subject to guess identity. Verify same-key retries bind to the same attempt and that a new attempt has a distinct ID; keep immutable mappings when multiple IDs exist. Do not change send idempotency semantics as part of this proposal. If tags cannot be supported, retain unmatched receipts and alert; never pretend unknown emails were delivered.

D. Receipt insert, lookup/lock, optional match and projection must be transactionally consistent. Concurrent duplicates use unique constraint; concurrent distinct events serialize projection by attempt or compute from persisted ledger. Reconciliation periodically retries unmatched provider IDs in bounded batches; lock in a consistent order, use SKIP LOCKED where applicable. No outbound sends. Unmatched receipts remain distinct from failure; do not create deliveries. Reconciliation jobs must use existing authenticated scheduler or separately authorized route, chosen by Claude after P0b.

## 5. Projection and UI meaning

Use per-attempt fields, not outbox status mutations:
- accepted: provider API or email.sent (same acceptance meaning; neither proves inbox delivery)
- delayed: transient issue, no automatic resend
- delivered: recipient's mail server accepted the email; not inbox placement or a read receipt
- bounced: permanent rejection
- failed: provider reported sending failure
- suppressed: provider withheld delivery
- complained: spam complaint, retain independent complaint flag/time even if delivered earlier

Store fact timestamps independently. Late sent/delayed never erase delivered or negative terminal observations. A late complaint must not be lost. Conflicting terminal outcomes for one provider ID remain visible as conflict with a full fact timeline; do not invent a success/failure ordering. Use deterministic projection across all event permutations. Aggregate at intent level: display the newest intended attempt, with a separate indicator if earlier attempts had delivery or complaint; never silently credit a previous expired activation link to a newer attempt. Unknown/no webhook is not failed. No tracking opens or clicks, no individual recipient displayed by default.

Admin proposal: existing Control Room shows last 24h/7d accepted, delivered, delayed, failed/bounced/suppressed, complaint and unmatched counts by notification type; explicit denominator based on unique attempts accepted in a cohort and coverage window. Exclude pending/unknown from claims of actual delivery; no percentages on zero denominators. Show last webhook receipt and oldest unmatched age. Initial proposed alert threshold: unmatched >15 minutes or complaint >0; tune with owner. Use existing permissions and server-side authorization, no raw provider text. Account activation remains independent of transport.

## 6. Least privilege and retention

Reserve migration number only after Claude reviews current migration registry. Apply no migration in this branch. Use a restricted ingress writer / narrowly scoped SECURITY DEFINER RPC with fixed search_path and explicit EXECUTE grants, no PUBLIC EXECUTE. No account, role, verification or outbox mutation privilege from ingress. Dashboard read projection through existing permissions, not unrestricted event table exposure. Treat opaque message/delivery IDs as linkable personal data. Proposed 90-day receipt retention (owner approval), aggregate only when non-identifying; integrate with existing data-rights deletion/export and retention rules. Keep enough dedupe retention for retries/replays; expired history cannot re-create attempts or mutate business state. No secret or actual user email in fixtures, logs or docs. Separate preview DB, provider account/webhook and secret from production.

## 7. Verification matrix for Claude

- Valid signature, changed byte, missing header, wrong secret, stale/future signed timestamp; malformed JSON, invalid UTF-8, oversized streamed body and wrong method.
- Verify using genuine locally signed synthetic Svix fixtures; confirm actual SDK method/type/version. Test replay after failure and a fresh valid replay; never disable timestamp verification.
- Same receipt concurrently, different receipt IDs with equivalent facts, ID conflict; 503 on failed transaction and safe retry.
- Webhook before API result; API accepted but DB write failed; timeout with/without tag, unknown IDs, conflicting tag/ID, multiple attempts and concurrent reconciliation.
- All permutations of sent/delayed/delivered/bounced/failed/suppressed/complaint; older attempt webhook must not overwrite newer attempt. Preserve complaint independently.
- Assert zero outbound email calls, unchanged outbox status/quotas/claims, no activation/pass/role writes; permission denial across members and restricted staff; no PII or raw payload in logs or DB.
- Migration rehearsal using synthetic DB and runtime grants; npm ci, deps:check, audit, lint, typecheck, test:ci, build, both Playwright suites. Inspect preview response and dashboard at 320/375/768/1440px.
- Resend test delivery and bounce only in an isolated provider environment after approval. Verify actual event schema, retries, tag propagation, signing secret config and message-ID join. Never send real user mail for QA.

## 8. Rollout / handover

Phase A after P0b: Claude reconciles schema, approves migration reservation, implements receipt/attempt mapping and synthetic tests. Phase B: preview and owner-configured signing secret, inspect outcomes, dry-run rollback. Phase C: owner approval for production migration/config and webhook registration; switch on read-only admin metrics only after verified coverage. Disable provider webhook and receiver if rollback needed; retain ledger under retention policy. Existing outbox continues unchanged. No production config, data, webhook, branch protection or provider settings changed by audit agent.

Proposed files, not created: app/api/webhooks/resend/route.ts; lib/webhooks/resend/{verify,service,repository,projection}.ts; tests/resend-webhook.test.mjs; migration and grants to be reserved by Claude. Claude owns changes to email send adapters, notification jobs, admin integration and all merges.

## 9. Provider references (checked 2026-12-08)

- https://resend.com/docs/webhooks/verify-webhooks-requests
- https://resend.com/docs/webhooks/retries-and-replays
- https://resend.com/docs/webhooks/event-types
- https://resend.com/docs/webhooks/emails/delivered
- https://resend.com/changelog/message-id-for-sent-emails

This document is not a deployed feature, security certification, or evidence of delivery. Assumptions, retention/alert thresholds, attempt tags, and current schema require independent validation.
