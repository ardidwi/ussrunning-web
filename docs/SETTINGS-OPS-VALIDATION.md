# Settings & Ops validation

## Settings and migration 028

Migration 028 captures one welcome intent on verified account activation in the
same transaction. An account-scoped idempotency key prevents a second logical
welcome. The worker commits its claim before provider IO and retries the same
envelope and provider key inside the provider's idempotency window. A timeout
can leave the provider outcome uncertain. Inbox acceptance is a separate owner
test covered by [EMAIL-ACCEPTANCE-TEST.md](EMAIL-ACCEPTANCE-TEST.md).

Settings requires an active verified Super Admin. The database procedure
rechecks authority, validates allowlisted plain-text fields and expected
versions, and writes an audit entry on publish. Verification stays code-owned.
New queued messages freeze their presentation. Existing version 1 envelopes
remain renderable for retries. [Email snapshots](email-previews) contain
synthetic URLs and fixture content for Chromium review. The snapshots use the
existing public application logo. Confirm the intended CMS-hosted logo and
email-client rendering in the storage and email owner gates.

The Event Pass check-in response exposes an approved photo through the existing
private-avatar signer, with a maximum 300-second lifetime. Missing or rejected
photos get a clear fallback. [Attendance semantics](ATTENDANCE-SEMANTICS.md)
defines what counts and why registrations and cancelled records are separate.

## Run the signed-in suite

Run the normal checks with Node 22 and the locked dependencies.

    npm run test:e2e
    npm run test:e2e:signed-in

Playwright starts Next development on loopback. A test-only preload directs the
reserved database address to an in-memory PGlite server on loopback. That server
applies the repository's migrations to synthetic seed data and simulates Neon
Auth sessions. Real routes, authorization guards, loaders, and bounded queries
run against that data. The browser harness uses an owner database connection
for its fixture. Separate PGlite tests exercise the non-owner runtime grants
and directly invoke protected server actions. The harness is gated out of
Vercel and production build/start processes.

The signed-in suite covers the member lifecycle, member routes, Admin workspace
access and Super Admin governance. It captures seven authenticated surfaces at
320, 375, 768 and 1440 px, settings keyboard focus, and the five required email
templates at 320 and 600 px with a blocked-image pass. CI stores browser failure
artifacts. Local evidence is written under test-results by default. Set
USS_EVIDENCE_DIR to a dedicated evidence directory for review.

## What the evidence verifies

System Health separates configuration, database connectivity, schema markers,
migration ledger and runtime privileges. Its Resend setup and provider acceptance
checks cannot establish inbox receipt. Storage groups are separate by visibility,
and historical upload records stay distinct from current connectivity and CORS.
Production signed-in acceptance stays pending. Only the protected System Health
page runs the bounded read-only checks, using the same configuration validators
and runtime privilege check as the release CLI.

Production Neon Auth sessions, storage URLs and CORS, cron scheduling, inbox
receipt and real operational acceptance require isolated or owner-approved
environment checks. Neither the synthetic browser suite nor the release CLI
sends real email or writes to the production database.
