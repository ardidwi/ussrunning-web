# System audit, December 2026 (pre-go-live)

Independent full-system audit of the integrated application (base `main` be97920: wave 2, audit P2,
brand/particle, tooling, settings & ops 028, hardening 029). Branch `local/system-audit`. All evidence comes
from PGlite tests and the local signed-in harness. No remote database, no real email, no push.

Severity: **P0** launch-blocking security or data loss. **P1** must fix before launch. **P2** follow-up.

## Findings

| ID | Sev | Area | Evidence (file:line, at be97920 unless noted) | Status |
|----|-----|------|-----------------------------------------------|--------|
| AUDIT-01 | P1 | Member identity / privacy | `database/migrations/020_member_identity.sql:47-60`: `uss.member_profile_missing` ignores `privacy_consent_at`. Only `/join` records it (`lib/auth/cutover-account.ts:11-21`, called at `lib/auth/flow-service.ts:116`). An account created any other way, through the provider pass-through or a sign-up without an immediate session, became "complete": Member Card, RSVP, Event Pass (owner, managed and job) and avatar processing, all with `privacy_consent_at NULL`. | **Fixed** dfbad97 (migration 030, onboarding step, avatar gate `lib/member/identity-repository.ts:32`) |
| AUDIT-02 | P1 | Authn / provider proxy | `app/api/auth/[...path]/route.ts:20` forwarded every browser POST to Neon Auth, including `sign-up/email`, `change-email`, `update-user`, `delete-user` and `change-password`. That bypassed the app's consent step, validation and per-operation limits. No app flow uses the route: every flow is a server-side SDK call to `NEON_AUTH_BASE_URL`. | **Fixed** e050626 (POST denied with 404 except `sign-out`; GET unchanged). See the proof below. |
| AUDIT-03 | P1 | Events / check-in | `uss.events.checkin_enabled` defaults to false (`database/migrations/004_events.sql:9`). The scanner refuses with `CHECK_IN_DISABLED` (`lib/checkin/check-in-repository.ts:24`). No service, action or UI could set it (`lib/events/event-repository.ts:10-13` column list), so check-in could not be used for any Event created in the CMS without manual SQL. | **Fixed** 63f2e99 (check-in enable and window in the Event CMS, validated, revisioned and audited, kept out of public reads; no migration needed) |
| AUDIT-04 | P2 | Auth UX | A sign-up without an immediate provider session returns `requiresSignIn` before any account exists (`lib/auth/flow-service.ts:111`), so the `/join` acknowledgment cannot be bound and is not recorded. After 030 the member is asked again in onboarding, which is safe and tested. The cost is that the member acknowledges twice. | Mitigated by 030. Optional UX follow-up. |
| AUDIT-05 | P2 | Registration / waitlist | Cancelling frees a seat, but the waitlist is not promoted and the waitlisted runner is not notified (`docs/EVENT-REGISTRATION-SERVICE.md:9`; lifecycle spec step 8). The next registrant gets the seat. | Open. Product decision. |
| AUDIT-06 | P2 | Authn | Suspension does not revoke provider sessions (`docs/HARDENING-OPERATIONS.md:262`). App guards still deny on every request. | Carried over (owner: Neon Auth admin API) |
| AUDIT-07 | P2 | Authn / provider proxy | `GET /api/auth/*` is still a pass-through. It serves `get-session` and provider redirect links, all bound to the caller's own session or token. Narrowing it needs the provider's callback and redirect paths confirmed with Neon Auth. | Open (auth owner) |
| AUDIT-08 | P2 | Auth configuration | The app owns email verification (009). If the Neon Auth project requires provider-side email verification before it creates a session, flows (2) and (9) behave differently: no session until the provider's own link is used. This cannot be checked offline. | Owner check in the Neon console |
| AUDIT-09 | P2 | Test coverage | The harness has no object storage. In the lifecycle spec the photo upload and the photo shown at check-in therefore render their "unavailable" states; bytes and URLs are covered by `tests/member-identity.test.mjs` and `tests/check-in-identity.test.mjs`. The notification job (job-issued pass plus email) is not run in the harness, which would need Resend and cron configuration that the System Health spec asserts are absent. It is covered by `tests/notification-job.test.mjs`, and the welcome email by `tests/membership-activation-acceptance.test.mjs`. | Open (test infrastructure) |
| AUDIT-10 | P2 | Data / rollout | After 030 deploys, existing accounts with `privacy_consent_at NULL` (for example legacy imports) are sent to the privacy step at their next member page. Accounts created through `/join` are unaffected. | Expected. Tell support. |
| AUDIT-11 | P2 | Lint | One existing `no-img-element` warning in `features/events-cms/EventEditor.tsx:58`. No errors. | Open (cosmetic) |

No P0 findings. These areas were re-checked with no new issue: direct routes and server actions per role,
owner-scoped reads and IDOR (registration, pass, export, avatar route), CMS media `purpose='cms'` isolation
(event cover, media picker and library), registration and check-in concurrency, duplicate scans, export
isolation, System Health disclosure, and rate-limit coverage. Most of this was already covered by the
existing PGlite suites; the new specs extend that coverage.

## Migration 030 (`database/migrations/030_privacy_consent_completion.sql`)

- `CREATE FUNCTION uss.member_privacy_acknowledged(uuid) RETURNS boolean`, STABLE, `search_path=pg_catalog,uss`.
  The avatar decision uses it, and it is also the 030 System Health marker.
- `CREATE OR REPLACE FUNCTION uss.member_profile_missing(uuid)`: same signature, `text[]`, STABLE and
  search_path. It now appends `'privacyConsent'` when `privacy_consent_at IS NULL`.
- Every caller tests cardinality or reads the names: 021 `issue_event_pass_for_job`, the registration and
  pass repositories, and profile reads. `profileCompletion` now counts 5 required items.

**Is 030 mandatory for safe membership activation?** Yes. e050626 closes the browser bypass, but a
legitimate path (sign-up without an immediate session, AUDIT-04) still creates members with no recorded
consent. 030 is the only server-side guarantee that such a member gets no card, RSVP, pass or photo
processing before acknowledging.

**Is it compatible?** Yes, and the change is additive.

- `/join` accounts already have `privacy_consent_at`, so their completion does not change.
- `tests/migration-030-upgrade.test.mjs` applies 001–009, writes `/join`-shaped and legacy rows, then applies
  010–030 in order. The `/join` row is missing only `avatar` (from 020); the legacy row is missing
  `avatar` and `privacyConsent`. Re-running is a no-op.
- The runtime role can execute both routines (`tests/membership-activation-acceptance.test.mjs`).

## Owner priority: membership activation evidence

Everything below was run against PGlite with all migrations 001–030 and a non-owner role holding exactly
`database/runtime-grants.sql`, using real modules end to end. Only Neon Auth and the email provider are fakes.
File: `tests/membership-activation-acceptance.test.mjs` (4 tests, all pass).

| # | Requirement | Evidence |
|---|-------------|----------|
| 1 | Signup with an immediate provider session | `verification_required` / `link`; account `pending_verification`; one verification email |
| 2 | Signup without an immediate session | `{verification_required, requiresSignIn}`, no account row. First login provisions a pending account; the member requests the link, verifies and logs in. Privacy is then asked in onboarding (not assumed). |
| 3 | Duplicate registration | Result is deep-equal in shape to (2). No email is sent and no row is written. |
| 4 | Privacy consent persisted | Stamped once with one `member.privacy_consent.accepted` audit row and no marketing opt-in. The timestamp is unchanged after logout and login. A provider-only account is `PROFILE_INCOMPLETE` (`requireCompleteMember`) until it acknowledges, and `sign-up/email` is denied by the proxy policy. The harness lifecycle spec does the same in the browser (`e2e/signed-in/lifecycle.spec.ts`). |
| 5 | Provisioning via 027 under runtime grants | Roles = `["member"]`. A direct `INSERT` into `account_roles` by the runtime role fails with 42501. |
| 6 | Verification request and resend | Immediate resend → `VERIFICATION_RESEND_COOLDOWN` with `retryAfterSeconds`. After the cooldown, two resends succeed; the fourth → `RATE_LIMITED` (quota 3). Refusals send nothing. |
| 7 | Token consumption and replay | A superseded token is refused, the latest activates, and a replay never returns `verified`. |
| 8 | Permanent Member ID | `USS-nnnnnn`, `member_id` and `barcode_value` are issued at provisioning and do not change through verification and login. An owner `UPDATE` of `member_number` fails with "immutable". |
| 9 | Login after verification | `{signed_in, returnTo:"/dashboard"}`. A wrong password returns an error. |
| 10 | Super Admin eligibility and bootstrap | Runtime role → 42501. citext preflight = `public`. Pending → `ROLE_TARGET_INELIGIBLE`, unknown → `ROLE_TARGET_NOT_FOUND`, suspended → `ROLE_TARGET_INELIGIBLE`, active verified → `OK`, repeat → `ALREADY_BOOTSTRAPPED`, another account → `ROLE_BOOTSTRAP_CLOSED`. Exactly one `role.bootstrap` audit row. The citext-namespace refusal is covered by `tests/member-identity.test.mjs` ("bootstrap preflight…"). |
| 11 | Welcome email idempotency | Exactly one `member_welcome` intent. Two job runs send it once, and the row ends `sent`. Retries and timeouts are covered by `tests/welcome-email.test.mjs`. |

### Proof that e050626 does not break sign-up, login or sign-out

- No browser code uses the pass-through. `tests/auth-provider-proxy.test.mjs` scans `app/`, `components/`,
  `features/` and `lib/`: nothing references `/api/auth/*`, and there is no browser auth client
  (`@neondatabase/auth` react/vanilla/ui, `better-auth/client`, `createAuthClient`). `lib/auth/client.ts`
  posts the form to the `runAuthOperation` server action.
- Sign-in, sign-up, password reset and sign-out are server SDK calls (`lib/auth/flow-service.ts:43-48`,
  `lib/auth/flow-actions.ts:22`). The installed SDK's server methods fetch `NEON_AUTH_BASE_URL` directly; the
  test pins that line of `@neondatabase/auth` 0.6.0-beta. The member shell signs out through the `signOut`
  server action.
- Email links never target the route. Verification is `/api/account/verify-email` and reset returns to
  `/login?flow=reset`; both are pinned.
- Allowed `POST sign-out` still passes the shared bucket. Every denied path returns 404 before any limiter or
  upstream work; path-traversal, case and encoded variants are tested.
- Flows 1, 2 and 9 pass end to end in the acceptance test. The signed-in harness, whose sessions come from the
  provider's `get-session`, passes in full.

## Community-run lifecycle (signed-in harness)

`e2e/signed-in/lifecycle.spec.ts` runs on real routes, in order:

1. The admin creates a public Event in the CMS with capacity 2, waitlist and check-in enabled, then publishes
   it and opens registration.
2. A member without the acknowledgment is held at onboarding ("1 of 3 · Privacy acknowledgment"). An empty
   submit shows an inline error. After acknowledging, the member lands on the Member Card, with one audit row.
3. Two RSVPs are Confirmed and the third is Waitlisted.
4. The member opens their Event Pass and the QR is shown.
5. Staff check-in shows "Checked in" and the runner's name, with the photo slot present.
6. Scanning the same pass again shows "Already checked in".
7. Exactly one attendance record exists, and it appears in the runner's attendance history.
8. A confirmed runner cancels. The waitlisted runner stays waitlisted (AUDIT-05), and the next registrant is
   Confirmed.

The harness gained two synthetic personas (`consent`, `waitlister`) and a public test-only Event Pass keyring
(`e2e/harness/pass-key.mjs`).

## Responsive QA

The UI changed in this lane is the onboarding privacy step and the Event CMS check-in section.
`e2e/signed-in/responsive.spec.ts` checks it at 320, 375, 768 and 1440 px: no horizontal overflow, text
contrast inside `.uss-avatar-editor`, and the 13 px floor. All pass.
