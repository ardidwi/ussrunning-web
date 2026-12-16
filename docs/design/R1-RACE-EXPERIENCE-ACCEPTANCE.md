# R1A/R1B race experience acceptance checklist

Status: proposed engineering handover, not an implemented feature or release approval.
Date: 2026-12-16 WIB.
Original source baseline: `91275068bece0235f2174ea506e1184b58dffe28`. Reconciled source baseline: `6de19a2e9c835a54d0acd7eb68750d9b9bb36d31`.
Authority: owner rules of 2026-12-16 and owner-supplied USS Running Master Handover V3.0, sections 0, 2-4, 7-11, 14-15. The checked-in [race/training spec](USS-RACE-TRAINING-MASTER-SPEC.md) V2.0 decision log controls current approval status; the V3.0 handover update in PR #41 corroborates it. This checklist does not change governance, grant permissions or reserve a migration number.

## 1. Observed baseline and ownership

Remote main tree inspected: 1,548 entries, non-truncated; migration 039 is present with race catalog, entries, target revisions, preferences, feature switches and monthly aggregate routine. No dedicated race/training route, feature or service directory found. This is source evidence, not proof about Claude's unpushed work or runtime behavior.
The live member route `app/dashboard/page.tsx` loads the existing dashboard and registration history through `features/member-dashboard/components/DashboardScreen.tsx` and `DashboardOverview.tsx`. Reuse `components/dashboard/MemberDashboardShell.tsx`; do not mistake the older `MemberOverview.tsx` reference for the active route.
`app/admin/page.tsx` uses `features/cms/navigation.ts`, CmsShell, permission gates and AdminOverview. Existing admin navigation has no Race Hub entry. Crew-only users are directed to check-in. New staff permission and module integration belong to Claude, not this PR.
`app/join/page.tsx` and `app/login/page.tsx` use AuthShell; homepage uses HomeMotionExperience; Member Card has its own route and screen. KEEP these approved surfaces and check-in, attendance, security and existing operator workflows. Do not edit them to fit a new feature.
Existing PRs #27 (homepage baseline guard) and #33 (CMS media library) are independent lanes. No source overlap with this new documentation file was observed; local agent worktrees are inaccessible.
The current main already includes first-event copy improvements. Do not repeat them. Main push CI run 49733242230 reported success. Public page inspection was unavailable and Vercel access did not establish live deployment lineage; screenshots and runtime acceptance remain unverified.
The root AGENTS.md and roadmap retain early-development delivery language and the continuity file is dated 11 December. Latest owner rules take precedence for this lane: isolated branch, PR, exact candidate CI and READY preview, no direct main writes, treat live data as production. Do not rewrite those governance files as part of this task.

## 2. Visual contract (applies to all new screens)

- Existing USS ground/card/text/accent tokens (#070707 / #141414 / #FFFFFF / #FF3B21), square panels, Impact sparingly, Arial/Helvetica for UI, tabular counts/durations. No new theme or dependency; dark text on brand red. Use actual approved assets only.
- Reuse current shell, shared fields, buttons, feedback and spacing. Keep Member Card one interaction away. Do not add a second global navigation or crowd the dashboard.
- Desktop: 24px panel padding, existing shell and 12-column composition where useful. Mobile: 16px gutters/padding, one column for detail, two compact KPIs only if legible. Controls 52px; targets at least 44px preferred, visible focus; caption floor 13px.
- One first-glance question and primary action per screen; exceptions next to their action. Operational screens are calm and data-first; public/editorial brand remains unchanged.
- Proposed routes and navigation below are contracts for Claude, not permission to implement them in this documentation lane. Owner approves actual design comparison before material composition changes.

## 3. R1A member acceptance (Claude)

| Screen / proposed route | First-glance question / action | Acceptance |
| --- | --- | --- |
| RJ-01 /dashboard/races | What is my next finish line? / Add a race | Next race and target, planning/registered/history views, actual counts, source/status provenance. No invented counts or training CTA implying availability. |
| RJ-02 /dashboard/races/new | Is my race already listed? / Search catalog | Search before propose; choose edition then category; inherited date/location/timezone; at least one official HTTPS website or organizer Instagram for new proposal. Member Instagram separate, reuse existing handle; D01 approved explicit no-Instagram-account option; no effect on ordinary membership. Duration or explicit finish-only; support interest unchecked by default (D06 approved). |
| RJ-03 /dashboard/races/[entryId] | What am I preparing for? / Edit target | Own record only; approved sources, category and race-local date, self-reported registration, target and average pace incl. stops when defined; preserve revision history. Withdrawal and stale version recovery. |
| RJ-05 shared states | What happened and what can I do? | Loading, genuine empty, pending proposal, unavailable, denied, stale edit, uncertain save; reconcile before retry. No false success, automatic write replay or PII in URL. |

Use English product copy: "Planning", "Registered (self-reported)", "Finish only", "Pending catalog review", "Your race entry is not an organizer registration." Do not conflate external race entries with USS RSVP, check-in, Member Card entitlement or community attendance. R2 results/history comparisons are a separate release; do not fabricate PB or verified results.

R1A dependency gates: D01-D10 approved; D09 legal gate satisfied for R1A/R1B only. Implement approved source/profile normalization, separate permissions, data rights, versioned targets, and one active entry per edition (D04). Migration 039 recorded applied by lead; any later migration needs isolated rehearsal and explicit owner approval by number. No arbitrary server fetch of submitted URLs, no duplicate handle storage, no inference of fitness from race goal. Preserve existing membership when Instagram absent.

## 4. R1B staff acceptance (Claude)

| Screen / proposed route | First-glance question / action | Acceptance |
| --- | --- | --- |
| RH-01 /admin?module=races | Which races are our members attending? / View cohort | Existing Control Room; month/year, discipline, category, status, source, country, interest filters; data-as-of and local date scope; 3-4 KPIs (editions, unique runners, entries, registered entries), shortlist before trend; review queue separate. |
| RH-02 /admin?module=races&edition=... | Who is going and in which category? / View runner | Approved source links, category bars, participant cards/table, search and pagination, self-reported status, targets, optional interest. |
| RH-03 /admin?module=races&runner=... | What race context can we support? / Back to cohort | Purpose-limited authorized name, ID, approved photo/handle and relevant race history; jersey size only in accepted program context. No contact, health, barcode, emergency or private training data. Audit detail access. |
| RH-04 /admin?module=races&view=catalog | Which entries need review? / Review proposal | Pending and conflicts separate from published cohort; approve/reject/merge versioned and audited. No silent rewrite of entries or targets. |

Default layout proposal: list/detail control center, 8-column shortlist and 4-column review rail on desktop; stack rail below list on mobile, compact filters that wrap or use an accessible drawer. Alternate: classic KPI strip and trend-first only when owner prioritizes trend analysis. Obtain comparison with actual USS shell and synthetic data. Use chronological default sort; no individual target/health/Instagram ranking. Support interest is not consent or promised inventory. Do not add partner access or S1 operations in R1.

## 5. Independent acceptance oracle (synthetic only)

Use V3.0 section 11 fixture. In May 2027, Trail A has runner 1 registered 25K, runner 2 registered 50K, runner 3 planning 25K. Road B has runner 1 registered half marathon and runner 4 planning 10K. Exclude withdrawn runner 5 and cancelled race C; separate pending proposal and postponed/unknown-date review.
Expected successful aggregate before pagination:

| Scope | Editions | Unique runners | Entries | Registered entries | Planning entries |
| --- | ---: | ---: | ---: | ---: | ---: |
| All eligible | 2 | 4 | 5 | 3 | 2 |
| Road | 1 | 2 | 2 | 1 | 1 |
| Trail | 1 | 3 | 3 | 2 | 1 |
| Registered filter | 2 | 2 | 3 | 3 | 0 |

Registered-only unique runners = 2, not 3. If runner 1 expresses interest on both entries, interest entries = 2, unique interested = 1, partner consent not implied. At limit=1, full-scope KPI totals stay identical. Assert counts independently against seed rows, not against the UI's own implementation. Test empty next month, unavailable query, delayed response, small prior base, source conflict, year boundary and race-local date. Unknown/unavailable is a dash or explicit state, never zero. All KPI/chart/list values use the same validated filter and as-of snapshot; broader trend scope must be labelled. Count bars start at zero, text/table alternative for charts; no hover-only information. Use stable cursor, bounded queries and no shared private cache.

## 6. Claude engineering handover and release evidence

Suggested integration anchors (review latest actual files and Claude ownership first): app/dashboard/page.tsx, features/member-dashboard/components/DashboardOverview.tsx, components/dashboard/MemberDashboardShell.tsx; app/admin/page.tsx, features/cms/navigation.ts, features/permissions/model.ts, lib/authz/permissions.ts. New domain routes and services per V3.0 sections 7-9. These are functional integration boundaries, not ChatGPT edit targets.
R1A and R1B ship together after approvals. Member self-only, staff scoped reads, crew denied direct access, server rechecks permissions after revocation; no reliance on hidden navigation. Reuse current profile and data-rights workflow; audit and retention reviewed. Separate community registration/attendance data and external race data. Migration 039 is allocated and recorded applied; do not modify it or assume the next migration number is free. Reconcile current schema, grants, lock order and rollback with owner and Claude. No production data changes for QA.
Before release, record exact SHA and actual synthetic test results: duplicate/withdraw/stale/retry, source validation and proposal conflict, profile compatibility, direct-ID access and revoked permissions, fixture totals and pagination, empty/error/unknown states, export/erasure, existing auth/card/RSVP/scanner regressions. Measure 100k-entry isolated workload against proposed V3.0 budgets; no production capacity claim. Verify 390x844 and 1440x900 rendered screenshots before/after; add 320/768/1920, keyboard, screen reader, 200% zoom, contrast, reduced motion, mobile devices when authorized. Owner approves screen composition; no screenshots collected in this documentation task.
Record gate results with exact SHA: GitHub CI, Vercel preview READY, then production READY tied to merge. Do not merge on prior baseline success or unavailable preview evidence. No live signups, scans, roles, mail or writes for testing.

## 7. Reference application and next task

This is an original checklist derived from the owner-supplied V3.0 and repository source inspection. The three dashboard references in V3.0 section 12 inform shared filter consistency (w95), calm hierarchy and independent count QA (Otabek), and metric owners/guardrails (Borghei). The other ten references are retained in the master source register as coaching, performance, terrain and evidence research; no third-party code, assets, datasets, scripts or training rules are copied or executed. License/pin and qualified review remain required before reuse. Repository frontend-design and design-review skills guide use of existing visual language and rendered evidence, not a generic redesign.
Training/progress acceptance documentation exists in this reconciled package; T0/T1 must not start until separate approval. Review R1A/R1B actual preview when Claude makes it available, then apply only evidenced scoped copy/CSS fixes. No placeholder dashboard or fake production values.

## Current owner decision overlay (16 December 2026)

- D01-D10 approved as written in the checked-in V2.0 decision log; D01 explicit no-account exception, D04 one active entry per edition, D07 edition local start date with current Jakarta month default. D09 legal/privacy/retention review satisfies R1A/R1B launch gate only.
- D11-D15 NOT approved. Do not start coaching T0/T1, S1 or T3 without separate owner approval. D10 is not S1 release approval. These checklists document future acceptance, not authority to implement or activate features.
- Migration 039 is recorded by the owner as applied to production with empty race tables and both race switches OFF. This is a source-recorded ruling, not an independent production database inspection. No migrations or grants changed by ChatGPT. Every subsequent migration needs isolated rehearsal evidence and explicit owner "Approve <number>" before lead execution.
- race_journey and race_hub remain OFF until owner reviews actual My Races and Race Hub screenshots at 390 and 1440 widths and explicitly authorizes enabling them. No rendered screenshot supplied or verified in this reconciliation.
- HOLD all ChatGPT merges pending green main CI after Claude's rate-limit fix, rerun candidate CI, exact Vercel READY (reviewer-confirmed only when tied to exact SHA), scope and main divergence checks. PR #41 contains this binding owner update; it is not edited here. Never bypass gates. Earlier statements of proposed/pending decisions are superseded only to the extent explicitly stated above.
