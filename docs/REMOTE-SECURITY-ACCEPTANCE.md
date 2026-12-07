# Remote hardening — security acceptance (2026-12-08)

Scope: isolated audit branch; no production environment, database, secrets or account changes.

## Implemented
- Baseline CSP (base-uri self, object-src none, frame-ancestors none), nosniff, framing denial, referrer restrictions, first-party camera permission and production-only HSTS.
- Candidate CSP is report-only on built environments; it is not a full XSS prevention policy. No CSP reporting endpoint is configured.
- CI high/critical dependency audit, read-only default workflow token and no persisted checkout credentials.
- Separate JavaScript/TypeScript CodeQL advanced workflow. Confirm repository settings do not already use CodeQL default setup, which can conflict with advanced setup. CodeQL v4 follows GitHub's maintained major-tag guidance; remaining mutable action references require a reviewed pin/maintenance decision.
- Source-level regression coverage, not evidence of running browser or security tests.

## Independent release gates (Claude)
1. Run npm ci, deps:check, npm audit --audit-level=high, lint, typecheck, test:ci, build and both Playwright suites. Investigate failures, do not suppress them.
2. Inspect response headers on a production-like preview for public, auth, dashboard, admin and API pages. Confirm no sensitive response is shared-cacheable; validate actual cookie attributes, canonical origin and session continuity. Confirm preview cannot use production secrets, data or signing keys.
3. Check CSP report-only violations and browser console. Verify login, email activation, photo upload/crop, canvas, gallery and scanner (including camera permissions and worker loading). Never switch the candidate CSP to enforcement until incompatibilities are resolved and a stricter script strategy is reviewed.
4. Run cross-account and cross-role negative tests using synthetic accounts. Check every affected action, storage access, event registration/pass and role changes. Existing application authorization guards have not been weakened or replaced.
5. Verify CodeQL run and review alerts. Confirm GitHub branch protections, secret scanning, dependency alerts, and production deployment checks separately; no repository settings were changed.
6. Verify production runtime role, session revocation and MFA feasibility separately. Do not enable RLS, change provider settings or rotate real secrets without explicit approval.

Rollback: revert isolated security commits if necessary before merging. Do not force-push main. Production promotion remains a separate owner-controlled step.
