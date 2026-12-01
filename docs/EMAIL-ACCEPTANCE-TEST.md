# USS Running — Real email acceptance test (D0.1 / D0.10)

Status: **prepared, not executed.** Running it sends real email and needs separate explicit owner approval.
Prepared 2026-12-01 by the lead agent after the owner completed the D0.1 Resend configuration.

This test proves **delivery readiness**. **Configuration readiness** is checked separately and recorded in
[GO-LIVE-DELIVERY-PLAN.md §10](GO-LIVE-DELIVERY-PLAN.md#10-status-deliverable). They are reported separately.

## 1. Configuration as reported by the owner (2026-12-01)

| Item | Value | Verified by agent |
| --- | --- | --- |
| Resend workspace / region | `ussrunning`, Tokyo (ap-northeast-1) | Owner-reported only |
| Sending domain | `mail.ussrunning.com`, DNS verified (SPF/DKIM) | Owner-reported only; DMARC alignment checked in step 0 below |
| Sender | `no-reply@mail.ussrunning.com`, name `USS Running` | Vercel Production has `EMAIL_FROM_ADDRESS` and `EMAIL_FROM_NAME` (sensitive, values not read) |
| API key | `RESEND_API_KEY` | Present in Vercel **Production only** (sensitive, value not read). Not set for Preview. |
| Base URL | `APP_BASE_URL=https://ussrunning.com` | Plain value confirmed in Vercel Production |
| Click / open tracking | Disabled | Owner-reported; required for T1 (one-time verification link) |

## 2. Preconditions (each is a separate owner approval)

| # | Precondition | Needed for |
| --- | --- | --- |
| P1 | A production deployment **created after** the env change (the deployment live on 2026-12-01, `a955c7f`, was built before `RESEND_API_KEY`/`EMAIL_FROM_*`/`APP_BASE_URL` were set and does not have them). The next main push (brand polish) satisfies this; or an owner-approved redeploy. | All |
| P2 | Canonical host decided and aligned (see §5): today `ussrunning.com` 308-redirects to `www.ussrunning.com` while `APP_BASE_URL` is the apex. | All links, auth cookies, canonical URLs |
| P3 | Neon Auth trusted origins / redirect URLs include the canonical production host (and the other host if both stay reachable). Owner checks in the Neon console. | Sign-up, sign-in, password reset |
| P4 | Neon backup branch + `db:migrate --status`, then migrations 010–027 applied (owner-approved D0.2). Signup/verification/resend only need 001–009 (already applied); the rest need 017, 020, 021 and later. | T2, T4–T6, pass |
| P5 | `CRON_SECRET` (≥ 32 chars) set in Vercel Production — **owner activation**. Until then `/api/jobs/notifications` returns 503 and no notification email is sent. | T2, T4–T6, pass |
| P6 | `EVENT_PASS_TOKEN_KEYS` + `EVENT_PASS_TOKEN_KEY_ID` set (D0.4). Without them T4 is sent without the pass link. | Event pass |
| P7 | Storage + bucket CORS (D0.3) for the onboarding photo, so the member reaches "complete" for pass eligibility. | Event pass |
| P8 | Settings & ops lane (D2.9) integrated: shared layout, restyled T1/T4–T6, **T2 welcome** (new notification type, migration 028). Before that, only the current plain templates can be accepted. | T2 + visual acceptance |
| P9 | Owner approval of copy for T2–T6 (EMAIL-DESIGN-BRIEF.md §7). | Final acceptance |

## 3. Test accounts and inboxes

- Use addresses the owner controls, at least: one Gmail, one Outlook/Hotmail, one Yahoo (spam placement differs by provider).
- One owner super_admin account (after `npm run admin:bootstrap`, approved separately) to confirm registrations and run check-in.
- One test event created from the CMS, `registration_open`, with capacity 1 so the second registration is waitlisted.

## 4. Test cases

Record for every email: received (Y/N), minutes from trigger, inbox vs spam/promotions, From name/address, subject,
links point to the canonical host over HTTPS, no tracking redirect domain, plain-text part present, renders on phone
(iOS Mail or Gmail app) and desktop, no token/barcode/contact data in the body except the one-time link.
Check SPF/DKIM/DMARC = pass in "Show original" (Gmail) for each provider.

| ID | Flow | Steps | Expected |
| --- | --- | --- | --- |
| E0 | Headers / DNS | Send E1 to Gmail; open "Show original". | SPF pass, DKIM pass (`d=mail.ussrunning.com` or `ussrunning.com`), DMARC pass; From `USS Running <no-reply@mail.ussrunning.com>`. |
| E1 | Signup → verification (T1) | On a phone, `/join`, create account with inbox A. | T1 arrives ≤ 2 min; link opens `/api/account/verify-email#token=…` on the canonical host; account becomes active; dashboard opens; a second click on the same link shows "already used/expired", not an error page. |
| E2 | Resend verification | New account with inbox B; do not click; use "Resend email" once; then try again immediately. | Second T1 arrives; only the newest link works (older one rejected); immediate repeat is rate-limited with a clear message and sends nothing. |
| E3 | Password reset (bonus) | "Forgot password" with inbox A. | Reset email from Neon Auth flow lands; reset link returns to `/login?flow=reset` on the canonical host. |
| E4 | Welcome (T2) | After E1 activation (requires P4, P5, P8). | Exactly one T2 within ≤ 5 min (one cron interval + run time); CTA `COMPLETE YOUR USS ID` opens onboarding; re-running the job does not resend. |
| E5 | RSVP confirmation + event pass (T4) | Member with complete profile registers for the test event. | T4 ≤ 5 min with run info card and `OPEN YOUR RUN PASS`; pass page opens for the signed-in owner only; link carries no token; one email only (no separate "pass available" email). |
| E6 | Waitlist (T5) | Second complete member registers for the full event. | T5 ≤ 5 min, calm tone, dashboard link. |
| E7 | Cancellation (T6) | Member cancels own registration; separately, staff cancels one from Participants with a reason. | T6 for each ≤ 5 min; staff reason not shown in the email. |
| E8 | Check-in uses the pass | Staff scans the E5 pass in `/admin?module=check-in`. | Check-in succeeds once; second scan reports already checked in. |
| E9 | Failure visibility | Owner may skip. Temporarily invalid recipient (e.g. a bounced test address). | Notification shows `failed — retry scheduled`, then `failed — final` after 3 attempts in the admin queue; no infinite retries. |

## 5. Domain findings to resolve before E1 (agent audit, 2026-12-01)

- `http://ussrunning.com` → 308 `https://ussrunning.com/` → 308 `https://www.ussrunning.com/`. HSTS is sent. `www` serves 200 with a valid Let's Encrypt certificate for `www.ussrunning.com` (expires 2027-03-01).
- `APP_BASE_URL` is the **apex**, but Vercel makes **www** the primary host. Effects after the next deploy:
  - every email link and the canonical/OG URL point at the apex and take one extra redirect (fragments such as `#token=` survive the 308, so verification still works);
  - Neon Auth sessions are host-only cookies on `www`; a callback to the apex is redirected to `www` before the cookie is read, which works but must be listed in Neon Auth trusted origins;
  - SEO canonical points at a redirecting URL.
- **Recommendation (owner decision):** since the official domain is `https://ussrunning.com`, make the apex the primary domain in Vercel (redirect `www → apex`, 308) so it matches `APP_BASE_URL`. The alternative is `APP_BASE_URL=https://www.ussrunning.com`. Either way, add the chosen host (and the redirecting one) to Neon Auth trusted domains, then redeploy.
- Same-origin checks (`/api/member/data-export` Origin/Sec-Fetch-Site) compare against the request host, so they work on whichever host serves the page.

## 6. Exit

D0.1 is **done** when E0–E2 pass on all three providers in the inbox. D2.6/D2.9 email acceptance is done when E4–E8 pass and the owner approves the copy. Record results (dates, provider, inbox/spam, minutes) in ENGINEERING-ROADMAP.md.
