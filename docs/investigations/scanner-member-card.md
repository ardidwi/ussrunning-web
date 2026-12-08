# Investigation: permanent USS Member Card for run check-in

**Date:** 2026-12-08 WIB  
**Source:** `ardidwi/ussrunning-web`, remote `main` observed at `34bcbecaaf4ae010370625e7180f77630b8cbbae`  
**Requested local branch/worktree:** `local/scanner-member-card`, `..\uss-scanner`  
**Status:** Read-only investigation complete; implementation and local commit blocked by workspace access. No tests, builds, dev servers, browsers, remote writes, or production changes performed.

## 1. Decision

The permanent Member Card is the normal credential for checking in to every run. The human-readable USS ID is the manual fallback. Staff must choose the run first. A card identifies a member; it never proves registration, entitlement, or attendance on its own.

**No migration is required for the confirmed-registration check-in path**, provided existing pass issuance, permissions and check-in invariants are retained. Preserve `event_passes` as an internal compatibility/provenance record; do not delete or null existing attendance relations. Resolve an eligible registration's existing active pass or issue its missing pass on the server. Existing event-pass credentials continue through the legacy path. Do not resurrect revoked or expired passes without a separate owner decision.

This is a source-level feasibility finding, not an integration or runtime acceptance result. Walk-in policy is not approved; a staff action can be designed but must remain disabled/absent until policy is confirmed. Recheck latest source and runtime grants before implementation.

## 2. How it works today

| Source | Current behavior |
|---|---|
| `features/check-in/model.ts` | `checkInHref()` points to `/admin?module=check-in`; `passShape()` accepts only `USS-EVENT:1:<43-character base64url token>`. |
| `features/check-in/components/ScannerScreen.tsx` | Staff selects an event; camera/manual value is accepted only if it matches the event-pass shape. UI explicitly rejects Member Cards. In-flight latch prevents duplicate submissions; server result is checked for event scope and confirmed attendance; photo, name, USS ID and check-in time are shown. |
| `features/check-in/api/actions.ts` | `submitCheckIn(eventId,value)` calls `scanEventPass({eventId,value})`. Event context uses permission-guarded managed event actions. |
| `lib/checkin/check-in-actions.ts`, `check-in-service.ts` | Server invokes `resolveManagedPassWithEffect(value,attendanceEffect)`, maps errors, and signs only authorized result photos. |
| `lib/passes/pass-service.ts`, `pass-validation.ts`, `pass-token.ts` | `events.manage` required for managed resolution; strict payload validation and token hash; server-only HMAC pass issuance; `issueManagedPass()` can issue for an eligible confirmed registration. |
| `lib/passes/pass-repository.ts` | `passTransaction()` locks accounts in stable order, operator role rows and event, then performs a fresh READ COMMITTED statement locking registration/pass. Final SQL checks authority, event, registration and pass state. |
| `lib/checkin/check-in-repository.ts` | `attendanceEffect()` uses durable actor/event rate accounting, validates check-in enablement/window, checks registration/account eligibility, inserts attendance linked to resolved pass, writes `check_in.created` audit entry, returns existing attendance on repeated scan. |
| `lib/checkin/check-in-config.ts` | Defaults 120 requests/60 seconds, configurable through existing `CHECK_IN_RATE_LIMIT_MAX_REQUESTS` and `CHECK_IN_RATE_LIMIT_WINDOW_SECONDS`. |
| `lib/member/identity-repository.ts`, `identity-service.ts` | Separate identity-only lookup uses `members.lookup`, a shared 30/minute barcode/manual quota and audited lookups; not attendance authorization. Do not substitute it for the event scanner permission/limit. |
| `lib/member/barcode-contract.ts`, `member-id-contract.ts` | Canonical permanent barcode `USS-<uppercase UUIDv4>`; manual ID parser accepts case-insensitive USS prefix, optional dash/leading zeros, bigint-safe decimal string. |
| `lib/member/member-card-service.ts` | Own card presentation uses `requireCompleteMember()`, existing `barcode_value`, member ID and signed avatar. |

### Schema and integrity

- Migration `004_events.sql`: unique `(event_id, account_id)` registration, unique registration per pass, unique attendance per registration. Registration and attendance foreign keys anchor event and registration identity.
- Migration `007_event_identity_anchors.sql`: guards against reassignment of historical registrations, passes and attendance.
- Migration `011_check_in_pass_relation.sql`: adds `event_pass_id uuid` to `uss.check_ins`, with composite FK `(event_pass_id, registration_id, event_id)` referencing `uss.event_passes(id, registration_id, event_id)` and ON DELETE RESTRICT. Legacy attendance can have NULL; new scanner writes must continue to link a valid pass. Triggers protect proof/time/operator and reject deleting/truncating attendance. Creates `uss.check_in_scan_limits` with primary key `(actor_account_id,event_id)`.
- Migration `020_member_identity.sql`: unique positive bigint `accounts.member_number`, immutable member identity including `barcode_value`. Use existing `uss.format_member_number()` for display where applicable. Never use JS Number for member_number.

The existing data model can express the new flow without a new table or column. No historical pass or attendance rewrite is required. The internal pass remains proof of the event-specific registration relation, not the card that the member needs to present.

## 3. Minimal implementation design

### Input and authority

Keep `submitCheckIn(eventId,value)` as the single server-action entry. Accept bounded, strictly validated payload with only eventId and value. Dispatch three explicit formats: permanent card (`memberBarcode`), manual ID (`parseMemberIdInput`), legacy event pass (`validateToken`). Unknown/malformed input returns a safe invalid code. Avoid broad regex acceptance, parsing arbitrary URLs, or logging input. Server validates independently of the frontend. Never accept accountId, registrationId, passId or confirmation status as authority from the browser.

Use `requirePermission('events.manage')` and the existing final SQL authority recheck. The member lookup screen remains a separate function. Staff action is attendance-specific; member identity is not returned for forbidden/unknown/not-registered scans. Keep event picker, staff permissions, signed-avatar policy and legacy scan route intact.

### Reuse the existing locked attendance path

Prefer extending `passTransaction` with an explicitly managed member-check-in mode rather than implementing another attendance writer. Implementation must be reviewed against the latest code before editing:

1. Resolve target account by exact immutable barcode or bigint member_number, and registration by the selected event. A protected server-only preflight may obtain just internal identifiers to construct the existing `candidate(eventId,registrationId)`; no PII is returned. Preflight is not authorization. Never generate a candidate from browser-supplied identity. Count all authorized, event-scoped attempts (including unknown and malformed member input) against the shared scanner quota, not only successful preflights. Avoid adding a second quota debit for a single scan.
2. Lock actor and target account in stable UUID order, actor roles, then selected event and registration/pass, matching existing lock order. Repeat the exact identity and event lookup in the final statement. If the preflight's IDs no longer match, reject/retry rather than using a stale candidate. Recheck authority in SQL, member status active and verified, confirmed registration, event state and visibility/eligibility, check-in enabled and valid opening/closing times, and pass state. Preserve existing profile-completion rules for issuance; existing pass resolution deliberately does not re-apply photo completion (see `pass-service.ts`). Do not introduce a less restrictive issuance route. Reject an absent/unconfigured signing candidate for an otherwise eligible missing pass; do not synthesize a token or attendance.
3. Factor `scan_rate` and rate-limit decision before pass issuance / attendance, so a throttled request cannot create a pass. Reuse the existing `check_in_scan_limits` row and configuration for member card, manual ID and legacy credential. Existing legacy format rejection currently occurs before this rate CTE; do not create an unmetered identity-lookup path. Maintain existing error precedence and documented behavior, except explicitly reviewed format handling. Consider bounded application-level rate protection for rejected invalid event IDs separately, without changing permission model.
4. If no registration, return `NOT_REGISTERED_FOR_EVENT`. If cancelled or not confirmed, retain distinct existing registration errors; waitlisted/pending/rejected are not admitted. If target account inactive or unverified, return `ACCOUNT_INELIGIBLE` (never confuse with operator `ACCOUNT_SUSPENDED`).
5. Reuse an active pass for that registration or insert a signed candidate with the existing issuance audit. Use the existing `resolved` CTE including the inserted row as attendance input; in PostgreSQL a data-modifying CTE's RETURNING output is needed to refer to a just-inserted pass in the same statement. Audit issuance and attendance with the real staff actor. No pass token is serialized to the scanner UI. Do not overwrite a revoked/expired pass or generate another pass for an existing registration.
6. Reuse `attendanceEffect` / its single attendance insert and audit. Use `event_pass_id`, registration ID and selected event ID, preserving composite FK. Repeated/concurrent scans must return original attendance with original actor/time, never insert a second row or rewrite history. Event/registration locking and unique constraint must continue to defend against duplicate writes. Ensure existing historical attendance remains displayable without fabricating a pass reference. Recheck any changes to existing attendance-vs-revocation precedence rather than silently changing semantics.
7. Return the existing scoped `ScannerDTO` on committed `CHECK_IN_SUCCESS` or `ALREADY_CHECKED_IN`. Approved private avatar is signed after the write, as today; photo signing failure should fall back to explicit photo unavailable (if supported by existing signer), never report an uncommitted success. Network uncertainty -> reconnect and scan again. Keep `scopedResult`, scan latch, result focus, rate-limit countdown and camera stop/restart behavior.

An alternative two-step implementation (protected pass issuance followed by the existing resolver) may be less code but can issue a pass before rate/window checks, change issuance/attendance atomicity and require reconstructing a token from signing keys. Do not adopt it without proving these controls. The proposed single locked write avoids an extra credential round-trip and maintains the existing audit relation.

## 4. UI and server results

| Server outcome | Staff display / behavior |
|---|---|
| `CHECK_IN_SUCCESS` | Checked in, photo or explicit no-photo fallback, name, USS ID, selected event, committed timestamp. |
| `ALREADY_CHECKED_IN` | Already checked in; same identity and original timestamp, no new attendance/audit. |
| `NOT_REGISTERED_FOR_EVENT` | Not registered for this run. Walk-in action only when explicitly enabled by owner-approved policy and authorized server eligibility/capacity result. |
| `REGISTRATION_CANCELLED`, `REGISTRATION_NOT_CONFIRMED` | Do not admit or silently promote. |
| `ACCOUNT_INELIGIBLE` | Member is not active / verified or otherwise ineligible. Do not disclose more identity than needed. |
| `MEMBER_BARCODE_INVALID` / `MEMBER_NOT_FOUND` | Safe invalid/unknown member message; no account details. For legacy codes retain `PASS_INVALID`, `WRONG_EVENT`, revoked/expired messages. |
| `CHECK_IN_RATE_LIMITED` | Existing countdown; stop camera and disable rescan until delay ends. |
| Check-in disabled/closed/not open/unconfigured | Existing server error, no attendance. |
| Operator forbidden/session errors | Existing ServiceFeedback / access restriction. |
| Network / server error | Outcome not confirmed; reconnect and retry. No optimistic green result, no offline writes. |

Camera label: "Scan USS Member Card". Manual label: "Member ID or barcode". Hint: "Enter your USS ID (e.g. USS-000123) or scan the Member Card. Existing Event Pass QR codes are also accepted." Keep keyboard and camera flows identical on the server.

## 5. Walk-in policy — not approved, do not enable

The current `lib/registrations/registration-repository.ts` registration mutation uses `$1` (actor account) as target for mode `register`, applies public registration windows and may create a waitlisted registration. It is **not** a safe managed registration-for-another-member API. Do not call it with a spoofed actor or bypass capacity, required fields, eligibility, consent, cancellation or existing waitlist rules.

After explicit owner approval, add an explicit staff confirmation step with server-issued/validated event and member scope. A dedicated guarded command must lock target account and event, re-evaluate current capacity including simultaneous RSVP/walk-in, recheck registration status and check-in window, and create a confirmed registration only if all approved policy requirements pass. Audit real actor and source (confirm allowed registration source values), then issue internal pass and attendance through the normal protected flow. Decide whether post-registration-close walk-ins, waitlist promotion, re-registration after cancellation, eligibility/custom fields, incomplete profiles, and notification behavior are permitted. Reject when full, never overbook or auto-promote. No walk-in write, no fake availability promise until policy approval. Whether walk-in-specific durable policy configuration needs schema changes is a separate decision; it does not block confirmed registration scans.

## 6. Member experience and backwards compatibility

- Member Card remains the single check-in credential. Use existing barcode, ID, owner guards and download functionality. Do not rotate/re-issue identities.
- Replace per-event pass entry links (`features/event-pass/components/PassEntry.tsx` and its production call sites) with "Open Member Card" and registration status guidance. Confirmed registration is still required.
- Replace member pass screen at `features/event-pass/components/EventPassScreen.tsx` or its production entry with registration information and Member Card link. Preserve bookmarked `/dashboard/registrations/[id]?eventId=...` ownership guard and event details. Prefer avoiding any `app/dashboard/**` edits while Claude owns P0b unless coordinated. Preserve design-system fixture coverage or migrate the fixtures in the isolated branch; do not expose a legacy code on production screens.
- Important: hiding QR in JSX is not sufficient if a production server component still serializes `pass.data.barcode.value` to the client. Adapt the production read model to return only registration data (or sanitized status metadata). Review direct member pass actions (`lib/passes/pass-actions.ts`) and other callers before retiring or restricting credential exposure; do not break staff resolution or existing issued passes. Existing notification templates may still reference passes: leave Claude-owned `lib/email/**` and `lib/notifications/**` untouched and hand over copy/link changes.
- Keep legacy QR scanner accepting existing valid `USS-EVENT:1:` values; do not revoke stored passes. The change is presentation and the new scanner input, not removal of the pass protocol.

## 7. Candidate file ownership and gates

Potential production changes (not yet applied):

- `lib/checkin/check-in-actions.ts`, `check-in-service.ts`, `check-in-types.ts`, `check-in-repository.ts`
- `lib/passes/pass-repository.ts`, `pass-service.ts`, `pass-validation.ts` (reuse signing, no auth/notification edits)
- `features/check-in/api/actions.ts`, `model.ts`, `components/ScannerScreen.tsx`, scanner reference fixture if necessary
- `features/event-pass/api/actions.ts`, `model.ts`, `components/EventPassScreen.tsx`, `components/PassEntry.tsx`, relevant member registration presentation/call sites (coordinate dashboard ownership)
- Focused scanner/member-card regression test files; update existing fixture expectations without running them until owner authorizes.

Prohibited: `lib/auth/**`, `lib/email/**`, `lib/notifications/**`, `app/login/**`, `components/SiteHeader.tsx`, AuthFlow. No changes to agent branches, no remote push, no database migrations. Claude alone integrates and runs gates.

### Later acceptance (not run)

1. Member card + manual ID resolve same confirmed registration; legacy pass still valid. One attendance row and one `check_in.created` audit per registration; pass issue audit only on first issue.
2. Existing pass, missing pass, revoked/expired pass, absent signing key, pre-existing legacy attendance; canceled/waitlisted/pending/rejected registration; inactive/unverified/suspended target and unauthorized operator.
3. Wrong/unknown/malformed inputs, bigint max boundary, stale preflight, cross-event/cross-account attempts, revoked operator role between preflight and transaction; no PII leakage.
4. Rate limit shared across member barcode, manual USS ID and old pass, including invalid/unknown attempts; no side effects on denial; verify real runtime grants for all existing SQL operations.
5. Concurrent scans by two staff, cancellation or suspension racing check-in, concurrent pass issuance, event window and enabled-state changes; preserve atomic attendance + audit, duplicate result original timestamp.
6. Walk-in disabled pending owner policy; after approval test last-place concurrency, full event, duplicate walk-in, waitlist and required eligibility/consent constraints.
7. Member-facing event details show Member Card link, no visible or serialized per-event barcode on production presentation, owner authorization unchanged, existing bookmarked links remain safe.
8. Physical Android/iPhone camera and manual input, keyboard/focus, photo unavailable, network failure and retry, rate-limit countdown. Do not run these gates during Claude's current work.

## 8. Execution blocker / local handover

The audit environment has no Windows checkout or mounted Git worktree. A read-only `git ls-remote https://github.com/ardidwi/ussrunning-web.git refs/heads/main` failed with `Could not resolve host: github.com`. Source was inspected through the GitHub connector only. Creating or modifying a GitHub branch would publish remote changes and violate the requested local/no-push workflow. No local repository was fabricated and no commit was claimed.

On the actual Windows checkout, after confirming the path and branch do not already exist, the local owner can run:

```powershell
# From the actual USS Running repository, do not alter the current worktree.
git fetch origin main
git worktree add -b local/scanner-member-card ..\uss-scanner origin/main
Set-Location ..\uss-scanner
# Copy this document into docs\investigations\scanner-member-card.md.
git add -- docs/investigations/scanner-member-card.md
git commit -m "docs(scanner): investigate permanent member card check-in"
```

If a branch/worktree already exists, inspect and coordinate; never force-reset, delete or overwrite another agent's work. After the document is committed, implement the migration-free confirmed-registration flow in that worktree with the above invariants; keep walk-in disabled until approval. Review actual diff and commit locally only; no tests, builds, browsers, dev servers, push or deployment until owner authorizes. This document is the completed deliverable of the current read-only investigation, not an implemented scanner or release approval.
