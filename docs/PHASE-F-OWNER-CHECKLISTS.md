# USS Running — Phase F owner checklists

Status: **prepared 2026-12-02, nothing executed.** Every gate below needs its own explicit owner approval in chat
before the agent runs any command against production. Read together with
[GO-LIVE-DELIVERY-PLAN.md §10](GO-LIVE-DELIVERY-PLAN.md#10-status-deliverable),
[EMAIL-ACCEPTANCE-TEST.md](EMAIL-ACCEPTANCE-TEST.md) and
[USS-OWNERSHIP-MIGRATION-PLAN.md §14](USS-OWNERSHIP-MIGRATION-PLAN.md#14-dedicated-uss-neon-ownership--preflight-2026-12-02).

Rules for every gate: secrets are never pasted into chat or committed; the agent never prints env values;
each gate records date, operator, evidence and rollback point in ENGINEERING-ROADMAP.md.

Recommended order: **F0 decision → F1 → F2 → F3 → F4 → F5 → F6 → F7.** F0 may be *decided* first but
executed after F1 if the owner prefers to stabilise the database before moving ownership.

Environment variable names below are taken from source (`scripts/production/readiness.mjs`,
`lib/media/storage/neon-s3-provider.ts`, `lib/email/config.ts`, `scripts/database/migrate.mjs`,
`scripts/admin/bootstrap.mjs`). Re-check `.env.example` after the Hardening lane lands.

---

## F0 — Dedicated USS Neon ownership (decision)

Facts and options: [USS-OWNERSHIP-MIGRATION-PLAN.md §14](USS-OWNERSHIP-MIGRATION-PLAN.md#14-dedicated-uss-neon-ownership--preflight-2026-12-02).

- [ ] Owner chooses **A. transfer the existing project** (if Neon confirms a Vercel-managed project can move to a
      dedicated USS organization with its Neon Auth intact) or **B. controlled migration** to a new USS-owned project.
- [ ] Owner creates the USS Neon organization with named admins, MFA and USS billing (owner action; agent does not create accounts).
- [ ] Owner confirms whether F1 runs before or after F0 execution.
- [ ] Nothing in Elevation Junkies or personal Neon/Vercel scopes is touched outside the approved project.

## F1 — Production database: identify, back up, rehearse, migrate, grants

Known: the production branch (`br-autumn-glitter-auh7rine`, owner-reported) is at **009**; the QA branch
`br-little-butterfly-auzt580t` is at **029** with a 010–029 rehearsal, rate-limit, runtime-grant and Super Admin boundary
checks done (owner/ChatGPT-reported; backup snapshot `snap-delicate-bread-au8hmeiz`). Vercel Production's
`DATABASE_URL`/`NEON_AUTH_BASE_URL` come from Neon integration store `store_ZqVIZRXK5ey7H0yV` (neon-aqua-battery,
shared with Preview); equality with endpoint `ep-still-river-au4rkcdl` and the connection role are **not yet proven**
(no Vercel CLI here; nothing decrypted). The runtime almost certainly connects as the integration owner.

**Hard rule:** migrate production **009 → 030 in one window**. The candidate code calls `uss.member_privacy_acknowledged`
(030); never run it against a database at 020–029 without 030. Apply 030 to the QA branch first and re-run the
membership acceptance there before production.

**Least-privilege runtime role (after migrating):** create `uss_app` (LOGIN, no CREATEDB/CREATEROLE/BYPASSRLS, not a
member of the owner role) → `psql "<owner unpooled URL>" -v app_role=uss_app -f database/runtime-grants.sql` → verify
with `npm run prod:ready` against a gitignored env using `uss_app` (runtime privileges OK, EXECUTE on
`uss.ensure_member_role(uuid)` and `uss.consume_rate_limit`, 027 guards enabled, not table owner) → Preview smoke →
owner replaces Production `DATABASE_URL`/`DATABASE_URL_UNPOOLED` with the `uss_app` URLs (first confirm the Neon
integration does not overwrite custom values; if it does, use new variable names plus a small `lib/db` change) →
redeploy. Migrations always run with the owner URL, never `uss_app`. Rollback: restore the previous URL and redeploy.

1. **Identify** (read-only, approved): owner opens Neon console → project → branches and confirms which branch/endpoint
   Vercel Production uses; agent compares by endpoint ID only (`vercel env pull` to a gitignored file, never printed) and
   runs `npm run db:migrate -- --status` against it.
2. **Backup:** owner creates a Neon branch `backup-pre-010-<date>` from the production branch (or a point-in-time restore
   branch). Record branch name and LSN/time.
3. **Restore rehearsal:** create `rehearsal-<date>` from the backup; point a local `.env.local` (gitignored) at it;
   `npm run db:migrate -- --status` → `npm run db:migrate` (applies 010–latest in order; runner refuses non-prefix history)
   → `npm run db:migrate -- --status` = all applied.
4. **Runtime role:** on the rehearsal branch, create a non-owner role (owner action in console or SQL), then
   `psql "$DATABASE_URL_UNPOOLED" -v app_role=<role> -f database/runtime-grants.sql`. Verify with System Health
   "Runtime database privileges" = OK, `\dp uss.account_roles` shows no INSERT/UPDATE for the app role, and
   `uss.ensure_member_role(uuid)` is EXECUTE-able by the app role.
5. **Rehearsal smoke** (preview deployment bound to the rehearsal branch, not production): signup provisioning,
   verification, admin suspend/reactivate, role grant/revoke, scanner lookup, pass issuance, data-rights execution.
6. **Production cutover** (separate approval, short write freeze): apply 010–latest → deploy current main (already
   compatible: code degrades to "unavailable" before migrations) → re-run `runtime-grants.sql` with the production app
   role → switch Vercel Production `DATABASE_URL` to the non-owner role (owner action) → System Health all-green for DB rows.
   027 order from Phase D: **apply 027 → deploy → re-run grants** (code is already deployed, so step order is satisfied).
7. **Rollback / forward repair:** migrations are additive; prefer forward fix. Full rollback = restore from the F1.2 backup
   branch (owner action) and redeploy the previous SHA. No destructive SQL without a separate approval.

## F2 — Object storage (public + private buckets, CORS)

Adapter: generic S3 client (`@aws-sdk/client-s3`) with a custom endpoint; presigned PUT signs `content-type`,
`content-length`, `cache-control`, `if-none-match`.

- [ ] Choose provider. Cloudflare R2 or any S3-compatible store is fine **if** it supports presigned PUT with
      `If-None-Match: *` conditional writes and signed GET for the private bucket — confirm on a test bucket first.
- [ ] Create two buckets: public (CMS media, public read) and private (member avatars, **no** public access). Names differ.
- [ ] Create a restricted access key limited to those two buckets (no account-wide keys).
- [ ] CORS on both buckets: allow `PUT` (and `GET` on public) from the canonical site origin only (see F7 host decision),
      headers `Content-Type`, `Cache-Control`, `If-None-Match`; no wildcard origins.
- [ ] Vercel Production env (owner sets, Preview gets separate buckets/keys): `AWS_ENDPOINT_URL_S3` (HTTPS origin only),
      `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `MEDIA_PUBLIC_BUCKET_NAME`, `MEDIA_PRIVATE_BUCKET_NAME`,
      `MEDIA_PRIVATE_URL_TTL_SECONDS` (60–900; member photos are capped at 300 regardless).
- [ ] Verify: System Health storage rows OK; one admin media upload and one member photo upload on a preview bound to
      rehearsal data; private avatar URL expires.
- [ ] Orphan cleanup: `node scripts/media/cleanup-orphans.mjs` is **dry-run by default**; any `--apply` (and
      `--scope=member-avatars --confirm-member-avatar-scope`) needs its own approval. Retention per DATA-RETENTION.md.

## F3 — Event Pass signing keys

Contract: `EVENT_PASS_TOKEN_KEYS` = JSON object `{ "<keyId>": "<64 hex chars>" }`; `EVENT_PASS_TOKEN_KEY_ID` = the active key id.
Rotation: add a new id to the object, switch `EVENT_PASS_TOKEN_KEY_ID`, keep the old id until old passes expire.

After approval the agent runs locally in cmd.exe (output written only to `%USERPROFILE%\uss-secrets\event-pass-keys.txt`, ACL restricted to
the owner, never printed or committed):

    node -e "const c=require('crypto');const id='k'+new Date().toISOString().slice(0,10).replace(/-/g,'');console.log('EVENT_PASS_TOKEN_KEY_ID='+id);console.log('EVENT_PASS_TOKEN_KEYS='+JSON.stringify({[id]:c.randomBytes(32).toString('hex')}))" > "%USERPROFILE%\uss-secrets\event-pass-keys.txt"

- [ ] Owner pastes both values into Vercel Production (sensitive), separate values for Preview; deletes the local file after.
- [ ] Verify with `npm run prod:ready` (values pulled to a gitignored file) and System Health.

## F4 — Notification scheduler

- [ ] Prerequisites: F1 (021+ applied), F3, D0.1 live sender.
- [ ] Owner generates `CRON_SECRET` (≥ 32 random chars) and sets it in Vercel Production only; `vercel.json` already schedules
      `/api/jobs/notifications` every 5 minutes (deployments with this schedule succeeded; Vercel Hobby would reject a sub-daily cron, so confirm the plan in billing).
- [ ] Until then the route returns 503 (fail closed) — verified live.
- [ ] After activation: System Health scheduler row OK; one queued synthetic notification on rehearsal data moves to `sent`.

## F5 — Real transactional email acceptance

Authoritative checklist: [EMAIL-ACCEPTANCE-TEST.md](EMAIL-ACCEPTANCE-TEST.md) E0–E9. Resend owner configuration is done;
do not redo it. Delivery is **unverified**.

- [ ] Prerequisites per E-case (E1–E3 need only F7 host alignment + current deploy; E4–E9 need F1, F2, F3, F4, migration 028 and owner copy approval).
- [ ] Owner provides Gmail, Outlook and Yahoo test inboxes; approves each send batch.
- [ ] Record inbox vs spam, minutes, SPF/DKIM/DMARC; add apex DMARC (`_dmarc.ussrunning.com`) — it was absent at audit.

## F6 — Super Admin bootstrap and signed-in operational acceptance

- [ ] Owner signs up with the intended super admin email on production and verifies it (E1).
- [ ] Owner sets `USS_SUPER_ADMIN_EMAIL` (e.g. `ussrunning@gmail.com`) **only** in the local environment used for the bootstrap command (gitignored file); it is not needed in Vercel Production. Note: `prod:ready`/System Health still list it as required — known P2.
- [ ] After approval: `npm run admin:bootstrap` (refuses unless the account is active+verified, no other active super_admin
      exists, and citext lives in `public`; audited).
- [ ] Grant a second super admin from `/admin?module=roles` (avoid single point of failure).
- [ ] Walk through: onboarding with photo → Member Card → RSVP → Event Pass → staff check-in (photo shown) →
      attendance history → admin dashboards → Settings → System Health. Record screenshots at 375 and 1440.

## F7 — Remaining owner decisions and field tests

- [ ] **Canonical host:** recommend making `ussrunning.com` primary in Vercel (redirect `www → apex`, 308) to match
      `APP_BASE_URL`; add the chosen host to Neon Auth trusted origins; then storage CORS uses that origin.
- [ ] D1.10 public copy (Join, Membership, Privacy) approval.
- [ ] Privacy Policy, Terms and retention periods ([DATA-RETENTION.md](DATA-RETENTION.md)) — legal review.
- [ ] Email copy T2–T6 approval (Settings shows "pending owner approval").
- [ ] Decision: an issued Event Pass stays valid after a later photo rejection (current behaviour) — keep or change.
- [ ] Physical iOS Safari + Android Chrome: camera crop/upload, Member Card download, QR scan outdoors.
- [ ] D4.4 dry run: one real community run end to end with crew.
- [ ] Domain/infrastructure ownership transfer (GitHub, Vercel, Resend, Neon) per the ownership plan.
- [ ] D5.10: exit early-development mode in AGENTS.md before beta.
