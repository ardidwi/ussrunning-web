# OWASP-oriented security review, December 2026 (Step 4)

Scope: the `main` source after the Step 2 hardening, reviewed against the OWASP Top 10 (2021). The review read code and
configuration only. The only requests sent to production were the non-mutating checks after deploy listed at the end.
It contains no member identifiers or production evidence; incident material stays in restricted storage outside Git.

Severity: **P1** fix soon (exploitable or a real gap), **P2** hardening, **Info** a confirmed control.

## Findings

| # | OWASP | Sev | Finding | Evidence | Recommendation |
|---|-------|-----|---------|----------|----------------|
| F1 | A05 | P1 | A malformed `next-router-state-tree` header on an RSC request still returns **500**. Next.js strips the RSC flight headers before the proxy runs, so the proxy guard never sees that header. | `node_modules/next/dist/server/web/adapter.js` (FLIGHT_HEADERS deleted before middleware); production: `RSC: 1` + a bad tree header on `/`, `/login`, `/join` → 500 | Vercel Firewall custom rule (needs owner approval): when the `next-router-state-tree` header is present and doesn't start with `%5B`, or is longer than 16 KB, deny with 400. Then remove the router-state check from `lib/security/malformed-request.ts`, which is unreachable. |
| F2 | A07 | P1 | Sign-up limits are per network (10/h, coarse 200/h). A rotating residential proxy gets around them, and nothing adds friction to automated sign-ups. | `lib/security/rate-limit.ts` `auth.register.network` | Turnstile on sign-up, plus per-email-domain limits (plan §1–2, `HARDENING-PLAN-2026-12.md`). **Status:** domain/account limits live (f4c2444); Turnstile built behind an owner switch, off until keys are set (`docs/HARDENING-OPERATIONS.md`). |
| F3 | A07 | P1 | Sessions pile up and can't be reviewed or revoked by the member; `last_login_at` is never set. | Step 1 facts (14 and 4 open sessions on two accounts); `providerSessionRevoker` is only used when an account is deleted | Security Center: list and revoke your own sessions; revoke on suspend/deactivate; set `last_login_at` (plan §3, §5). |
| F4 | A09 | P1 | Denied (403) and rate-limited (429) attempts aren't audited. Only successful actions write audit rows, so probing leaves traces only in platform logs. | `uss.consume_rate_limit` callers; `app/api/member/data-export/route.ts` returns 403/429 with no audit | Write a minimal audit/log event for denied or limited sensitive requests, with request id and keyed digest and no PII (plan §4). |
| F5 | A05 | P2 | The enforced CSP only covers `base-uri`, `object-src` and `frame-ancestors`. The full policy is still report-only and allows `'unsafe-inline'` scripts. | `next.config.ts` baseline vs candidate CSP | Review the report-only reports, move to nonce-based `script-src`, then enforce it. |
| F6 | A01 | P2 | The server-action origin check trusts the first `x-forwarded-host` value. That's safe on Vercel, which overwrites the header, but it relies on that platform behaviour. | `lib/security/malformed-request.ts`; it matches Next.js's own action check | Note as a platform assumption; re-check it if the app is ever fronted by another proxy. |
| F7 | A04 | P2 | The disposable-domain list is a static seed of about 53 domains, so new throwaway domains get through. | `lib/auth/disposable-email.ts` | Update the list from a maintained source in a reviewed PR, with no runtime dependency; combine with F2. |

## Confirmed controls (no finding)

- **A01 Access control:** every exported server action (26 files) reaches a permission check in its service layer (`requirePermission`, `requireCompleteMember`, `requireActiveAccount` and similar). The scan's leftover hits are public published-content reads, internal helpers, or the job-only pass issuer, which is deliberately not exported from a `"use server"` module. The export route takes the account only from the session; the IDOR route test in `tests/data-rights.test.mjs` proves client-supplied ids are ignored. The avatar route serves only the caller's own avatar, with `no-store`.
- **A02 Cryptography:** network and subject hashes use HKDF-derived keys with separate labels for rate limiting and audit; the job secret is compared in constant time over hashes, with a minimum length.
- **A03 Injection:** all SQL is parameterised. Template interpolation is limited to internal constants (a fixed table map, shared authority CTEs) and never takes user input. LIKE search escapes wildcards. There's no `dangerouslySetInnerHTML`.
- **A05 Misconfiguration:** nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, HSTS (production only) and `poweredByHeader: false`; encoded-path and malformed server-action requests now get 400/403/404 (verified in production).
- **A06 Components:** `npm audit --omit=dev` reports 0 vulnerabilities (December 8, 2026).
- **A07 Authentication:** login, forgot, reset and resend limits apply per network and per account, and fail closed; disposable domains are blocked before any side effect; the auth proxy only allows a fixed set of browser POSTs.
- **A08 Integrity:** uploads are checked by magic bytes against the claimed type and re-decoded by sharp with pixel and dimension limits.
- **A10 SSRF:** no server-side `fetch` takes a URL from user input.
- **Secrets:** no `NEXT_PUBLIC_` variables; the export response is `no-store` and never includes audit correlation data.

## Production checks after deploy (December 8, 2026, deployment of `c4c9c77`)

Each was a single GET or an empty POST with no session; nothing was written.

| Request | Result |
|---------|--------|
| `/api/member%2fdata-export`, `/join%00` | 400 |
| `/%61pi/member/data-export`, `/api/member/data%2Dexport` | 404 |
| Cross-origin `next-action` POST to `/join` | 403 |
| `/`, `/join`, `/login` | 200 (unchanged) |
| RSC router-state fuzz on `/`, `/login`, `/join` | **500, see F1** |
