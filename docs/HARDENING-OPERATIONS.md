# Hardening operations (D5.1 rate limiting, D5.3 logging, 7.4 readiness)

Wave 3 hardening lane, migration 029. This page is the operator reference for abuse controls,
structured logs, email delivery monitoring, readiness states and environment isolation. Measured
performance work is in [PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md).

## 1. Rate limiting (D5.1)

### Authority

`uss.consume_rate_limit(scope, subject_hash, limit, window_seconds)` (029) is the only authority.
Counters live in `uss.rate_limit_counters` in the shared PostgreSQL database, so every serverless
instance and cold start sees the same counts. No process-local counter is trusted.

- Sliding-window approximation: the previous window counts in proportion to how much of it overlaps
  the sliding window. The upsert takes the counter row lock, so concurrent calls are serialized and
  each attempt is counted exactly once. Denied attempts are counted too, so a client that keeps
  retrying stays limited.
- The function is `SECURITY DEFINER` with a fixed `search_path`. The runtime role gets `EXECUTE` only
  (`database/runtime-grants.sql`). It cannot read, reset or delete counters.
- Each call deletes at most 20 expired rows. Rows expire two windows after they start.
- Subjects are HMAC-SHA-256 digests. No IP address, email address or account ID is stored in plain
  form.

### Client identity: which header is trusted

| Environment | Client key |
| --- | --- |
| Vercel (`VERCEL=1`, set by the platform) | `x-real-ip`. Vercel's edge sets this header and overwrites `x-forwarded-for`. `@vercel/functions` `ipAddress()` reads the same header. IPv6 is bucketed by /64 and IPv4-mapped IPv6 is treated as IPv4. |
| Anywhere else (local, CI, another host) | One shared **coarse** bucket with a higher ceiling (`coarseLimit`). |

`x-forwarded-for`, `forwarded`, `cf-connecting-ip`, `true-client-ip` and `x-client-ip` are never
read, because a client can set them on a direct request. If an invalid or multi-valued `x-real-ip`
arrives, the request falls back to the coarse bucket. The HMAC key is derived with HKDF from
`NEON_AUTH_COOKIE_SECRET` using a dedicated label. Rotating that secret resets the counters and
changes nothing else.

> If a CDN or proxy (for example Cloudflare) is put in front of Vercel later, `x-real-ip` becomes the
> proxy's address. Revisit `lib/security/client-key.ts` before doing that.

### Policies (lib/security/rate-limit.ts)

| Scope | Subject | Limit / window | Coarse | On limiter failure |
| --- | --- | --- | --- | --- |
| `auth.login.network` | client | 30 / 10 min | 600 | closed |
| `auth.login.account` | email digest | 10 / 15 min | — | closed |
| `auth.register.network` | client | 10 / 1 h | 200 | closed |
| `auth.forgot.network` | client | 10 / 15 min | 200 | closed |
| `auth.forgot.account` | email digest | 3 / 1 h | — | closed |
| `auth.reset.network` | client | 10 / 15 min | 200 | closed |
| `auth.resend.network` | client | 10 / 1 h | 200 | closed |
| `auth.provider.network` | client (every allowed POST to `/api/auth/*`; only `sign-out` since AUDIT-02) | 60 / 10 min | 1000 | **open** |
| `newsletter.network` | client | 10 / 1 h | 300 | closed |
| `newsletter.account` | email digest | 3 / 24 h | — | closed |
| `media.finalize.account` | account | 60 / 10 min | — | closed |

Why each endpoint fails closed or open:

- **Closed** on the auth, newsletter and media endpoints. The protected operation already needs the
  same database, so failing closed costs no extra availability. Abuse on these endpoints is costly:
  credential stuffing, email bombing and repeated storage reads. The user sees `AUTH_UNAVAILABLE` or
  the existing "try again" message.
- **Open** on the Neon Auth pass-through only. That route's real work happens at the provider, which
  applies its own limits, and the route must keep working during a database incident. The event is
  logged as `security.rate_limit_unavailable`.

The new limiter does not re-implement or double count these existing quotas:

- the 009 verification cooldown and per-account window;
- the audit-derived **30/minute** `members.lookup` quota, shared by barcode scans and manual Member ID
  entry, with its audit rows;
- the media upload request quota;
- the 6/hour avatar quota;
- the scanner check-in window (`CHECK_IN_RATE_LIMIT_*`).

The manual member lookup is already durable and concurrency-safe: it takes a `FOR UPDATE` lock on the
actor's account row before it counts.

### Non-disclosure

- **Login:** a wrong password and an unknown email both return `INVALID_CREDENTIALS`. The per-email
  bucket applies to every email, registered or not.
- **Forgot password:** an unknown email returns `recovery_sent`, the same as a known one.
- **Signup:** an email that is already registered now gets the same result as a new signup without a
  session ("sign in to request verification"). Before this change it returned `ACCOUNT_CONFLICT`,
  "This email is already registered". Two residual signals remain, because the provider owns them:
  response timing, and whether a session cookie is set. Removing them needs provider-side support,
  for example an "you already have an account" email.
- **Rate-limit replies** never say which bucket fired.

### Bot protection seam

`lib/security/bot-protection.ts` defines a `BotVerifier` interface. The default verifier is a no-op
(`configuredBotVerifier()` returns `none`). No external service is provisioned and no environment
variable is needed.

Local signals on the newsletter form:

- a honeypot field `website`, visually hidden and `aria-hidden`;
- a client-stamped minimum fill time of 1.5 s. Clients can forge it, so it is a signal and never a
  security boundary.

Bot rejections end silently with the normal success shape and are logged as `security.bot_rejected`.
If a provider reports `unavailable` or throws, the check fails **open**. Only `fail` rejects.

The newsletter keeps this fail-open seam with no provider.

### Turnstile (auth forms)

Cloudflare Turnstile protects sign-up, sign-in, forgot password and reset password (`lib/security/turnstile.ts`,
`lib/auth/challenge.ts`). It is **off** until the owner sets all three variables in Vercel (Production and Preview):

| Variable | Value |
|---|---|
| `USS_TURNSTILE_ENABLED` | `true` (anything else is off) |
| `TURNSTILE_SITE_KEY` | the widget's site key (public) |
| `TURNSTILE_SECRET_KEY` | the widget's secret key (server only, never logged or sent to the browser) |

The widget's allowed hostnames in Cloudflare must include `www.ussrunning.com` and `ussrunning.com`. The pages read
the variables per request, but Vercel applies changed variables only to a new deployment, so redeploy after setting them.

- **When:** sign-up always. Sign-in and forgot: after 3 attempts for one email or 10 from one network in 15 minutes;
  reset: after 10 from one network. These counters count attempts, not failures: the runtime role can consume a
  bucket but cannot read one, and a read-only function would need a migration. They are the same for known and
  unknown emails, so the challenge never reveals whether an account exists. Un-challenged sign-ins never call Cloudflare.
- **Server checks:** `success`, hostname (ours; preview hosts only in preview), action equals the form, challenge
  no older than 300 s, 3 s timeout. Cloudflare enforces single use.
- **Outage:** a required check fails **closed** (`CHALLENGE_FAILED`, "try the check again in a moment"). Logged as
  `security.bot_unavailable` without the token. Failed checks write a `security.challenge_failed` audit row (403).
- **Misconfigured** (enabled, key missing): Settings & health shows failing, each request logs
  `security.turnstile_misconfigured`, and the forms run without the check.
- **CSP:** the candidate (report-only) policy allows `https://challenges.cloudflare.com` for scripts and frames.
- **Privacy:** before switching on, add a line to the privacy notice that Cloudflare processes the check.

## 2. Structured logging (D5.3)

`lib/observability/logger.ts` writes one JSON object per line with these fields: `ts`, `level`,
`event`, `requestId`, plus bounded context. Event names are code-owned.

| Event | Where |
| --- | --- |
| `auth.failure` | `runAuthOperation`. Code and operation only; validation errors are not logged. |
| `security.rate_limited` / `security.rate_limit_unavailable` / `security.bot_rejected` | Limiter and bot seam |
| `email.verification` | Outcome code for each verification issue, plus the delivery ID |
| `email.provider_accepted` / `email.provider_rejected` / `email.provider_timeout` / `email.delivery_state_uncertain` | `sendTransactionalEmail` |
| `notification.job_completed` / `notification.job_failed` / `notification.job_rejected` / `notification.delivery_step_failed` | Cron route and worker. Counts and duration only. |
| `storage.failure` | Media put, presign, read and delete; member avatar put and sign |
| `scanner.failure` | Unexpected check-in failures |
| `identity.failure` / `data_rights.failure` / `admin.metric_unavailable` | Replace the earlier free-text `console.error` calls |
| `db.connectivity_failure` | `lib/db` `query()`. Fires on transport errors, SQLSTATE class 08, 57P01–57P03 and 53300 only. |

### Redaction

Every line passes through `lib/observability/redact.ts`. The test file is
`tests/hardening-logging.test.mjs`.

- **Dropped by key, whatever the value:** passwords, tokens, secrets, cookies, Authorization, API keys,
  credentials, signatures, connection strings and database URLs.
- **Replaced with `[redacted:pii]` by key:** email, recipient, names, phone, address, IP and barcode.
- **Redacted by pattern in any string:** Resend keys (`re_…`), Bearer and Basic tokens, JWTs, AWS
  access keys, connection strings, URLs that carry credentials, pre-signed storage URLs, email
  addresses, auth cookie pairs and opaque runs of 32 or more characters. UUIDs are kept.
- **Errors:** only the class name and a code-shaped `code` (for example a SQLSTATE) survive. The
  message and stack never do.
- **Bounds:** depth 4, 30 keys, 20 array items, 300 characters per string. Control and line-separator
  characters are removed.
- A bare password inside free text has no recognisable shape, so passwords are only ever dropped by
  key. Callers never put user input into free-text fields.

### Request correlation

`proxy.ts` gives every matched request a fresh UUID: it sets `x-uss-request-id` on the request,
overwriting any value the client sent, and `x-request-id` on the response. The proxy matches
`/dashboard`, `/admin`, `/api/*`, `/login` and `/join`.

Public static pages stay outside the proxy so the CDN can serve them without a function hop. Their
server actions, such as the newsletter form, use Vercel's `x-vercel-id`. Outside Vercel they use a
generated ID. Every ID is format-checked before it is logged.

Support can ask a user for the `x-request-id` header from the network panel and search the logs for
that value.

## 3. Email delivery: acceptance, ambiguity and monitoring

- **Provider acceptance is not delivery.** `email.provider_accepted` and `status='sent'` mean only
  that Resend returned a message ID. Neither proves the message reached an inbox. System Health
  ("Actual email delivery") and the readiness CLI (state 6) never report delivery as passed. The
  evidence is the owner inbox test in [EMAIL-ACCEPTANCE-TEST.md](EMAIL-ACCEPTANCE-TEST.md).
- **An ambiguous provider timeout** (`EMAIL_PROVIDER_TIMEOUT`, default after 15 s) may still have been
  accepted. Retries reuse the same idempotency key, and Resend deduplicates for 24 h. The event is a
  warning, not an error.
- **Stale `sending` rows, scheduled path** (schema_version 1). The worker commits its claim before it
  calls the provider. `uss.claim_notification_for_job` reclaims a row that has stayed in `sending`
  longer than the 300 s lease. It retries with the same envelope and key, or, once attempts are
  exhausted, marks the row `failed` with `EMAIL_DELIVERY_UNCERTAIN`. `notification_stale_claim_idx`
  bounds that scan.
- **Stale `sending` rows, verification path** (schema_version 0). A crash between the claim and the
  outcome update leaves the row in `sending`. It is never replayed. The member can request another
  email after the 009 cooldown, which creates a new delivery and token. That case is logged as
  `email.delivery_state_uncertain` with `stage`.
- **Monitoring queries** are read-only; run them from System Health or an owner SQL session:
  - `SELECT count(*) FROM uss.notification_deliveries WHERE status='sending' AND COALESCE(claimed_at, queued_at) < now()-interval '15 minutes'`
    should be 0, or stay small and explained.
  - `SELECT last_error_code, count(*) FROM uss.notification_deliveries WHERE failed_at > now()-interval '24 hours' GROUP BY 1`
  - The System Health scheduler check already flags queued intents older than 30 minutes.
- **Alert hooks** need no code change and must not be created without approval. Point a log drain or
  monitor at these log events:
  - `notification.job_failed`, any occurrence;
  - `notification.job_rejected` with `JOB_NOT_CONFIGURED`;
  - more than 5 `email.provider_rejected` in 15 minutes;
  - any `db.connectivity_failure`;
  - a spike in `security.rate_limit_unavailable`.
- **Delivery webhooks** are evaluated, not built. Resend `email.delivered`, `email.bounced` and
  `email.complained` events could set `delivered`/`bounced` through the existing unique
  `(provider, provider_message_id)` index. That needs a public, signature-verified endpoint, a new
  secret (for example `RESEND_WEBHOOK_SECRET`) and a webhook resource in Resend. That is a separately
  approved enhancement; no production webhook was created.

## 4. Readiness states (7.4)

`npm run prod:ready` (`scripts/production/readiness.mjs`) reports seven separate states. Its
validators and privilege reads are shared with System Health through `lib/system-health/*.mjs`.

| # | State | How it is evaluated | Can it PASS? |
| --- | --- | --- | --- |
| 1 | Configuration presence and syntax | Shared `env-validators.mjs` | Yes |
| 2 | Schema and migration prefix | Migration runner in status-only mode: ordered prefix and checksums | Yes |
| 3 | Runtime database privileges | Shared runtime-privileges and role-authority reads: required routines executable (including `uss.ensure_member_role(uuid)` and `uss.consume_rate_limit`), 027 guard triggers enabled, no direct role INSERT or DELETE, runtime role does not own the tables | Yes |
| 4 | Resend connectivity, no send | Only with `--probe-resend`: lists domains read-only and checks the sender domain is verified. A send-only key gives INCONCLUSIVE. | Only when probed |
| 5 | Storage connectivity and CORS | Only with `--probe-storage`: `HeadBucket` and `GetBucketCors` on both buckets. Checks that the CORS rules allow a browser `PUT` with `Content-Type` from `APP_BASE_URL`. | Only when probed |
| 6 | Actual email delivery | Always `PENDING_OWNER_EVIDENCE` | Never |
| 7 | Authenticated E2E acceptance | Always `PENDING_OWNER_EVIDENCE` | Never |

Exit codes:

- `1` if any state is FAIL.
- `2` with `--strict` if any state is not PASS.
- `0` otherwise. The final line then reads `NOT GO-LIVE READY`, and no single "PASS" claim is printed.

The command has no write or send path, and `tests/hardening-readiness.test.mjs` enforces that. The
readiness probes do not cover a real send or upload; those happen only in the owner acceptance tests.

System Health gains two read-only checks in the same registry:

- `role-authority`: the 027 contract, read from the catalog.
- `abuse-controls`: whether the rate-limit routine is executable, whether the trusted client key is
  in use (otherwise the result is `unknown`), and that no bot provider is configured.

## 5. Production / Preview isolation (documentation only)

| Concern | Production | Preview | Why |
| --- | --- | --- | --- |
| Database | Neon main branch; pooled `DATABASE_URL` for a **non-owner runtime role** that has `database/runtime-grants.sql` applied; `DATABASE_URL_UNPOOLED` (owner) only for migrations | A Neon preview branch per deployment, or one shared non-production branch. Never the production branch. | Preview code can run unreviewed migrations and test data. The rate-limit counters and the audit log must not mix. |
| Auth provider | Production Neon Auth with the production hosts as trusted origins | A separate Neon Auth instance or branch, with preview hosts only. Its own `NEON_AUTH_COOKIE_SECRET`. | Sessions and cookies must not be valid across environments. The cookie secret also keys the rate-limit hashes. |
| Resend | `RESEND_API_KEY` for production only (already the case), with the verified `mail.` domain | No key (email degrades to `EMAIL_NOT_CONFIGURED`), or a separate restricted key with a test domain or sandbox recipients | Stops preview builds from emailing real members. |
| `APP_BASE_URL` | The canonical production origin, apex or www, decided once (see EMAIL-ACCEPTANCE-TEST P2) | The preview origin, or unset | Verification and reset links, and the storage CORS origin, derive from it. |
| Storage buckets | Dedicated public and private production buckets and credentials | Separate buckets and credentials; never the production private bucket | Private avatars and erasure must not cross environments. |
| Cron | `vercel.json` crons run on **Production only**; `CRON_SECRET` is set only there | No `CRON_SECRET`, so the job returns 503 and fails closed | Stops preview workers from claiming production intents. |
| Pass signing keys | `EVENT_PASS_TOKEN_KEYS` and `EVENT_PASS_TOKEN_KEY_ID` for production only; keep retired keys so issued passes stay valid | A different keyring | A preview pass must never verify at a production scanner. |
| Abuse controls | `VERCEL=1`: real client keys | `VERCEL=1` as well, against the preview database's counters | — |

## 6. Security review (hardening scope)

### Fixed in this lane

1. **Account existence at signup.** `USER_ALREADY_EXISTS` used to surface as "This email is already
   registered". It now returns the same result as a new signup without a session (§1).
2. **No per-client limits on auth.** Server-side Neon Auth calls leave the server's egress IP, so the
   provider's per-IP limits put every user in one bucket. Per-client and per-email durable limits now
   apply (§1).
3. **Unbounded finalize.** Media finalize could re-read storage objects without limit. It is now
   capped per account.
4. **Audit-quota scans that grow with history.** The lookup, upload and avatar quota counts used only
   `clock_timestamp()`, which is volatile, so they read every audit row the actor had ever written.
   An added, implied stable bound now range-scans one window, with identical results.
5. **Free-text logs.** Several `console.error` calls wrote free text; they are replaced by redacted,
   code-only events.

### Listed, not changed (owner or other lanes)

1. **Resolved by the system audit (AUDIT-02, docs/SYSTEM-AUDIT-2026-12.md):** browser POSTs are now denied
   except `sign-out`, and migration 030 makes the privacy acknowledgment part of completion. Original note:
   **`/api/auth/[...path]` proxies the whole Neon Auth API.** A direct POST to `sign-up/email` skips
   the app's consent recording and per-operation buckets (it is still subject to
   `auth.provider.network`). Recommendation: allow only the paths the provider flow needs, once those
   are confirmed with Neon Auth (auth owner).
2. **Suspension does not revoke provider sessions.** App guards re-read account status on every
   request, so access is denied immediately. The provider session cookie stays valid for
   `/api/auth/get-session` until it expires. Provider-side revocation needs the Neon Auth admin API.
3. **`requestOwnEmailVerification` is an exported server action.** It is bounded by the 009
   per-account cooldown and quota, but not by `auth.resend.network`. This is acceptable, and noted.
4. **Targeted lockout.** `auth.login.account` (10 per 15 min) lets anyone slow down logins for a known
   email. This is the usual trade-off against distributed guessing.
5. **Unused audit columns.** `uss.audit_logs.request_id` and `ip_hash` are never filled. Writing the
   correlation ID there would join audit rows to logs; it would need changes in every audited
   routine.
6. **Mobile hero performance.** On mobile with 4x CPU throttling, the home hero exceeds the
   long-task budget ([PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md)). The home/hero owner should
   address it.
7. **Not re-audited.** Private media and IDOR were spot-checked on the avatar route, data export,
   member actions and the media DTO, and no issue was found. A full authorization re-audit of every
   server action was not repeated in this lane.
