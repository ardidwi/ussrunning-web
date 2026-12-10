# Security hardening plan (Step 3, December 2026)

**Status:** plan only. Nothing here is built or enabled.
Every external service, environment variable, CSP change and privacy-notice change below needs explicit owner approval first.
This document contains no member data. Incident evidence is kept outside Git.

## 0. Baseline (verified in code, origin/main 10bff1f)

| Area | Today |
|---|---|
| Signup throttle | `auth.register.network` 10/h per trusted client key (coarse bucket 200/h). There is no per-email-domain or per-email bucket for signup. |
| Bot protection | `lib/security/bot-protection.ts` is a seam with a no-op verifier, a honeypot and a minimum fill time. Only the newsletter uses it. A provider `unavailable` result **fails open**. |
| Member number | Allocated by `DEFAULT nextval(...)` when the app account row is created, on the first signed-in request after signup and before email verification. |
| Suspend/deactivate | `uss.manage_account` (audited). The app guard denies the account immediately. Provider sessions are **not** revoked. |
| Session revoke | `providerSessionRevoker` (`admin.revokeUserSessions`) exists but is only called during super-admin deletion execution. |
| Export | Owner-scoped (IDOR test plus mutation check), same-origin, POST only, 3/h. There is no step-up, and denied or 429 requests are not audited. |
| `last_login_at` | Never set by the login flow (null for accounts that do have sessions). |

## 1. Anti-bot: Cloudflare Turnstile (server-verified)

Implement `TurnstileVerifier implements BotVerifier` behind the existing seam. No SDK dependency is needed: one `fetch` to the official `siteverify` endpoint.

- **Where**
  - **Signup:** always.
  - **Login, forgot and reset:** only after failures. Show the challenge when either of these is reached:
    - 3 failed logins for the same normalized email in 15 min;
    - 10 failures from the same network key in 15 min.
  - The failure counters are new `uss.consume_rate_limit` scopes that are incremented only on failure. They never reveal whether an account exists.
- **Server checks**
  - `success`;
  - `hostname` ∈ {`www.ussrunning.com`, `ussrunning.com`} (preview hosts only in preview);
  - `action` equals the operation (`register`, `login`, `forgot`, `reset`);
  - `challenge_ts` no older than 300 s.
  - Single use is enforced by Turnstile. Pass `remoteip` only from the trusted Vercel client IP, and never log it.
  - The request uses a 3 s timeout.
- **Outage behaviour (changes the seam)**
  - Signup with the challenge required → **fail closed** with "We couldn't confirm you're human. Please try again in a moment." plus retry.
  - A challenged login fails closed the same way. Un-challenged logins never call the provider.
  - The newsletter keeps fail-open.
  - `security.bot_unavailable` is logged without the token.
- **UI**
  - The widget sits inside the existing form card: keyboard reachable, a visible error, and re-render on expiry.
  - Check it at 320/375/768/1440, in dark backgrounds and in Indonesian browsers.
- **Approval needed**
  - A Cloudflare account and widget, with `TURNSTILE_SITE_KEY` (public) and `TURNSTILE_SECRET_KEY` (secret) set in Vercel Production and Preview.
  - CSP: `script-src`/`frame-src https://challenges.cloudflare.com`.
  - A line in the privacy notice (Cloudflare processes the challenge).
- **Tests**
  - Verifier contract: pass, fail, wrong host, wrong action, stale, timeout, malformed JSON.
  - Signup is rejected before any provider call, member number allocation or email.
  - The failure-counter threshold, and that it doesn't leak whether an account exists.

## 2. Tighter signup limits (no new service)

| Scope (new or changed) | Proposal |
|---|---|
| `auth.register.network` | 10/h → **5/h** (coarse bucket 100/h). |
| `auth.register.domain` (new) | Per normalized email domain: **10/h and 30/day**. Large public mail providers go on a reviewed allowlist with high ceilings (for example 300/h), so legitimate bursts at event launches aren't blocked. |
| `auth.register.email` (new) | Per normalized email: 3/day, which catches retry loops. |
| Disposable domains | Phase 1 blocklist (Step 2), checked **before** the provider signup call, so no member number or email is used. Since incident 2026-12-11 the same check also runs at account provisioning, which catches sign-ups made directly at the auth provider: a new identity on a listed domain gets no account, number or role. Both blocks write a `security.signup_blocked` audit row (scope `auth.register` or `auth.provision`, domain only, keyed network digest). |

All limits run before the provider call, and the public reply stays neutral. Bucket subjects are hashed, as the existing `identitySubject` does.

Fix **member number allocation timing**. Options, owner decision:
- **(a)** keep allocating at provisioning (simplest; numbers are never recycled);
- **(b)** allocate on verification.

(b) needs a migration and changes the immutable-ID contract, so (a) plus pre-provider blocking is recommended.

## 3. Sessions: revoke on suspension and deactivation

- After `manage_account` commits for `suspend`/`deactivate`, call `providerSessionRevoker.revokeAll(providerUserId)`. Record the outcome as an audited follow-up: `account.sessions_revoked`, or `account.sessions_revoke_failed` with a reason code.
  - If the provider is unavailable, add a retry row picked up by the existing notifications cron and show the pending state to the admin.
  - The app guard still denies immediately, whatever the provider result.
- **Prerequisite (open question):** `admin.revokeUserSessions` requires the provider-side admin role for the calling identity.
  - Confirm with Neon Auth which service identity is supported for server-to-server admin calls, or whether the Neon console or API offers per-user session revocation.
  - Never delete rows from `neon_auth.session` directly.
- **Session hygiene**
  - Set `last_login_at` on successful login.
  - Consider limiting concurrent sessions per user, or revoking other sessions on password reset. The incident showed 14 seven-day sessions for one account.

## 4. Step-up re-authentication before data export

- Require a **fresh session**: the session was created within the last 10 minutes, bound to the same provider user id that the app account maps to.
  - If the session isn't fresh, the export button opens a "Confirm it's you" password prompt.
  - The prompt re-authenticates the **same** email through the provider, then exports. No extra long-lived session is kept: the new session replaces the old one, which is signed out.
  - Passwords are never stored or logged.
- Keep the 3/h limit and the own-account projection. Add audited `data_rights.export.denied` with a reason code (`stale_auth`, `rate_limited`, `forbidden`, `origin`), request id and network digest, but no JSON body.
- **Tests:**
  - stale session;
  - wrong account;
  - CSRF/origin;
  - suspended and pending accounts;
  - concurrency (two exports at once still count against the limit);
  - redaction.

## 5. Security Center (design for super_admin only)

**Access**
- Two new permissions, `security.read` and `security.manage`, granted **only** to `super_admin`.
- Each is enforced in the service layer and again in SECURITY DEFINER SQL functions. A hidden nav item is not access control.

**Data**
- A signals table (`uss.security_signals`): `id`, `kind`, `account_id` (nullable), `network_digest`, `ua_digest`, `request_id`, `created_at`, `details jsonb` (reason codes only).
- Network and UA digests are HMAC-SHA256 with a dedicated, rotatable key (`SECURITY_DIGEST_KEY`, approval needed). No raw IP, token, password, precise location or device fingerprint is stored.
- Retention is 90 days for signals and 1 year for confirmed incidents, with a purge job.

**Signals (each is a reason, never a verdict)**

| Signal | Trigger |
|---|---|
| `session_burst` | 5 or more new sessions for one account within 10 min. |
| `shared_network_accounts` | 2 or more accounts created or used from the same network digest within 1 h. |
| `signup_to_export` | Data export within 30 min of account creation. |
| `malformed_burst` | 10 or more 400/404 malformed requests from one network digest within 5 min (needs Step 2 request handling). |
| `csrf_rejected` | Cross-origin server-action or export rejections. |
| `disposable_signup_blocked` | Phase 1 block. |
| `challenge_failed` | Turnstile fail or unavailable. |
| `network_risk` | See §6. |

**Views**
- A review queue (open, acknowledged, escalated, dismissed) with masked email (`r***@d***.com`) and USS ID.
- Per account: a timeline merging audit rows, sessions (count and times), exports, signals and request ids.
- Network correlation shows the digest only, plus "N accounts".

**Actions**
- Suspend or deactivate plus revoke sessions in one confirmed dialog. A reason is required, and the action is audited.
- No self-action, and the last super admin can't be locked out. A reactivation path is documented.

**Alerts vs incidents**
- Signals create alerts.
- A super admin promotes an alert to an incident, which has a scope, a timeline and a containment record.
- An email digest to super admins goes through the existing outbox, at most hourly and without PII.

There are no automatic bans from any signal.

## 6. Residential-proxy detection: soft signal only

- An interface `NetworkRiskSource.assess(clientKey) → "unknown" | "elevated"` whose default returns `"unknown"`. No paid IP-intelligence service without approval.
- An `"elevated"` result can only:
  - force the Turnstile challenge on signup or login;
  - require the §4 step-up for export;
  - raise a `network_risk` signal.
- It must **never** block, rate-limit harder or auto-suspend on its own. Shared and mobile carrier networks look the same.

## 7. Order and approvals

| # | Work | External or approval |
|---|---|---|
| 1 | Step 2: disposable block, `DISPOSABLE_EMAIL`, export request id and digest, malformed request → 400/404 | Pre-approved |
| 2 | §2 rate limits (domain and email buckets) | Code only |
| 3 | §3 session revoke on suspend/deactivate, plus `last_login_at` | Neon Auth admin capability check |
| 4 | §1 Turnstile | Cloudflare account, keys, CSP, privacy text |
| 5 | §4 export step-up | Code only |
| 6 | §5 Security Center (signals table, migration, UI) | Migration plus `SECURITY_DIGEST_KEY` |
| 7 | §6 network risk interface (no provider) | Code only; any provider needs approval |
