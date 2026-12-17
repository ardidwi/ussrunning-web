# USS Running integrated UX acceptance and release evidence

Date: 2026-12-17, 10:10 WIB. Status: checklist reconciled; integrated acceptance NOT RUN; owner merge HOLD.
Baseline: `3c4289bfd1c52b1bfc238342ea1492fa3cd1b8c7`. Product authority: [V2.0 master and decision log](USS-RACE-TRAINING-MASTER-SPEC.md), sections 2, 10-11, 14-15. Binding lane/release update: [PR #41](https://github.com/ardidwi/ussrunning-web/pull/41) (head a540827d97853ebb7aa2016c54e0cb06748368b1). Detailed domain acceptance: [PR #44](https://github.com/ardidwi/ussrunning-web/pull/44) (head b9e6296e608d7db1a040d6f86ae0fc122e7f54c3), superseding #36-39. Both are pending, not assumed merged. This is the cross-domain QA index and owner review packet, not a new product spec or permission grant.

## 1. Entry and release gates

Current main contains migration 039, R1 routes, Race Hub and services; R1 is deployed with flags OFF per owner. Rate-limit fix 52edbaf and subsequent main CI run 49963625379 passed. Fail-closed DB guard 1d3e407 is in main ancestry. Preview has no DB credentials per owner; DB-backed errors expected. Review static/logged-out copy/CSS only, use authorized synthetic screenshots for DB-backed pages, never reuse old preview links. All #40-45 remain HOLD for owner review; ChatGPT never merges.
D01-D10 approved; D09 legal review satisfied for R1A/R1B only. Migration 039 recorded applied by lead with empty race tables and switches OFF; not independently checked here. Every later migration: isolated rehearsal, owner explicit "Approve <number>", Claude execution only. race_journey and race_hub stay OFF until actual My Races and Race Hub screenshots at 390/1440 are reviewed and explicit owner enablement is given. R1A and R1B release together. R2 follows accepted R1 and validated result/data-rights contracts. D11-D15 owner decisions (17 December): D11 all adult members 18+, opt-in and explicit self-confirmation; no individualized plan for under-18/unknown. D12 rules engine; AI-drafted rules/templates require designated USS running coach sign-off; in-house USS doctor reviews safety once before T1; initial road 5K/10K/21.1K, beginner-intermediate; no AI coach/trained-AI claims. D13 training data private, staff aggregates only (<5 suppressed), delete 3 months after plan ends or member leaves Coach, member can delete anytime; legal confirmation pending with D09 reviewer. D14 North Star per master section 11, accountable USS owner and three community leads (roles only). D15 no integrations/exports for now. T1 still needs coach, doctor and legal gates; T2 follows validated T1. S1 remains separately approval-gated; D10 does not release S1.
ChatGPT owns literal copy, documentation and CSS-only changes with verified defects. Claude owns functional integration, tests, server, auth/security, permission, migration and flag operations. All testing below uses isolated QA synthetic personas and fixtures; no production write tests, personal records, credentials or tokens in evidence. Do not execute deferred feature work from this checklist.

## 2. Cross-domain acceptance matrix

Every row begins NOT RUN on the integrated candidate. A prior passing suite or documentation commit is not acceptance. Claude records actual run and evidence; ChatGPT reviews permitted UX evidence; owner decides D16 and launch. Proposed route names are from V2.0, reconcile actual implementation rather than invent routes.

| ID | Surface / persona | Expected observable outcome | Required evidence |
| --- | --- | --- | --- |
| PX-01 | Public home, Runs, Membership, Join/Login / signed out | Approved particle/home, dark auth and original assets intact; free membership, RSVP not a guaranteed place; confirmed status and Member Card check-in instructions clear. Existing public discovery and CTA destinations preserved. | Before/after screenshots and existing public navigation tests; review copy #40 if included. |
| PX-02 | MY USS / active member | Member Card within one interaction; profile completion and next confirmed run; registration and attendance distinct; existing quick actions; unavailable not empty. | Dashboard at 390/1440, keyboard and current route tests; review #42 if included. |
| PX-03 | Control Room / authorized admin | Needs attention and adjacent action; active accounts vs complete profiles; upcoming/ongoing empty state does not imply no historical events; counts not fabricated. | Overview at 390/1440, actual fixture counts, permission-specific states; review #43 if included. |
| R1-01 | RJ-01/02 / member | Add race: search first, select edition/category, source gate for new proposals, real Instagram or explicit no-account, duration or finish-only, interest off. | Catalog-only, missing proposal, duplicate/invalid source, profile exception and duration cases. |
| R1-02 | RJ-03/05 / member | Own entry, planning/registered self-reported, one active entry per edition; versioned targets, withdrawal, pending proposal, stale/unknown result recovery. | Synthetic lifecycle and concurrent requests; direct-ID wrong-owner denial. |
| R1-03 | RH-01/02 / admin and super admin | Month bucket uses edition local start date; current Jakarta month default; one filter scope, distinct runners vs entries; categories and provenance; no page-size count drift. | Independent oracle in section 3, month boundary, pagination and unknown-date cases. |
| R1-04 | RH-03/04 / scoped staff | Runner DTO minimized; separate review queue with explicit approval/rejection/merge and audit; no unrelated PII or partner access. | Staff/crew/member/anonymous permission and revocation matrix; review evidence with synthetic identifiers. |
| R1-05 | Flag-off and regression / all personas | Both race switches OFF preserve existing product; no direct-route or action bypass. Once approved in isolated QA, R1 never creates community RSVP, check-in, streak or Member Card entitlement. | Flag-off/on isolated tests, old product fixtures unchanged, read-only production verification after authorized release. |
| R1-06 | Data rights / owner and authorized reviewer | Export/erasure includes applicable race records and revisions; no foreign records, unrelated health data, partner sharing or PII logs. | Synthetic export/deletion, retention/FK and permission tests; lead confirms approved policy. |
| R2-01 | RJ-04 / member (after R1) | Finished/DNF/DNS, >24h duration, frozen pre-race target, exact distance/discipline PB, trail distance-best, provenance reset on correction. | #44 R2 oracle and super-admin versioned review; separately validated R2 data rights. |
| T-01 | T0/T1/T2 (review-gated) | 18+ opt-in/self-confirmation; approved road scope and signed-off deterministic rules; safety pause, private logs, aggregate suppression, 3-month retention and deletion rights subject to legal confirmation; no silent intensification. | #44 coaching oracle, coach and doctor sign-off and legal confirmation before launch. |
| S-01 | RS-01/02 (DEFERRED) | No support until separate approval; interest, offer, consent, reservation and fulfillment distinct, quota atomic, no direct partner access. | #44 conditional quota oracle, approved program rules, consent revocation/export denial after authorization. |
| T3-01 | Integrations (DEFERRED) | No integrations or exports for now (D15). | Separate release packet only if explicitly authorized later. |

### R1 add-on acceptance (approved 16 December)

| ID | Scope | Observable expected behavior |
| --- | --- | --- |
| R1-07 | Catalog CSV import | Imported editions/categories remain draft pending explicit admin publication; official sources unreviewed, existing HTTPS/Instagram validation; no fetching; "found in" preserved in audit. |
| R1-08 | Popular with USS runners | Published editions ranked by eligible active planning + registered entries; distinct member counts shown only at >=5, no member identity or profiles; same predicate as Race Hub. Check 4 vs 5 members, cancelled/withdrawn entries and screenshot review. |

Both add-ons are part of the owner screenshot gate. Lead owns all race code and visual polish. ChatGPT may prepare docs only; roles only, no personal names.

## 3. Independent count and state checks

R1 synthetic May 2027: Trail A has runner 1 registered 25K, runner 2 registered 50K, runner 3 planning 25K. Road B has runner 1 registered half marathon and runner 4 planning 10K. Withdrawn runner 5, cancelled race C, pending proposal and postponed/unknown-date reviews excluded from active eligible totals. Expected editions / unique runners / entries / registered entries / planning entries: all 2/4/5/3/2; road 1/2/2/1/1; trail 1/3/3/2/1; registered-only 2/2/3/3/0. At page limit 1, headline totals unchanged; runner 1 interest on both entries = 2 entries, 1 distinct runner, no sharing consent. Check against independent fixture rows, not UI-generated expected values. Zero only for known empty; unavailable labelled explicitly. Any broader trend scope labelled.
R2: exact road-half PB 6900s; after correction to 7300s verification resets and 7080s ties become best; DNF/DNS no duration/delta; 29h trail result valid; target edits after start do not change benchmark. T/S fixture execution deferred: T completion 2/4 = 50%, 110/160 minutes, known load 410 AU with RPE coverage 2/3; S conditional reservation-on-acceptance quota 5 = 1 reserved + 1 fulfilled + 3 available. These are synthetic expectations in #44, not achieved metrics or approved new policy.

## 4. Rendered owner review packet

Required for My Races and Race Hub: authorized lead-provided synthetic browser screenshots (not DB-backed Vercel Preview) at 390x844 and 1440x900; attach paired baseline existing shell and candidate with synthetic accounts, exact SHA, role, route, date/time WIB, viewport, state, environment and reviewer. Include 320/768/1920, existing 375 test viewport, long names/titles/durations, narrow filters, empty, unavailable, stale edit, unknown result, permission revoked and loading. Use same state/viewport in comparisons. No mockups, real member data or generated screenshots as evidence. Capture mobile/desktop hero, auth, Member Card and Control Room regression comparisons when affected. Use KEEP / REFINE / NEW and explain concrete visible defect before any CSS edit. D16 owner review remains open; explicit enable decision is separate.

Visual checklist: existing square #070707/#141414 panels, #FF3B21 CTA with dark text, white/muted text, Impact display sparingly and Arial/Helvetica UI. Reuse shell/tokens; one question and primary action, 3-6 meaningful KPIs with filter/period/as-of and exceptions next to action. No new theme, decorative chart, invented stats, hidden safety or consent text. 13px captions, 14px labels, 16px body/inputs, 52px primary controls, preferred >=44px targets; visible keyboard focus, logical order, semantic labels, text status, accessible chart alternatives, contrast (4.5:1 normal, 3:1 large text/control as applicable), reduced motion, 200% zoom, no horizontal page overflow. Physical iOS/Android when approved; record lab vs field Web Vitals separately, no inferred SLA.
Source audit found member grid single-column <=1000px, mobile shell <=767px, Control Room KPI two-column <=1199px and single-column <=539px. These are source facts, not rendered passes. Existing e2e/signed-in/responsive.spec.ts covers 320/375/768/1440 and overflow but its scoped contrast selector does not explicitly include all current Control Room containers. Claude extends coverage to actual new selectors, 390/1920 and keyboard paths; no test or CSS change here. Do not declare visual pass based on source or CI alone.

## 5. Exact-candidate execution and release sequence

1. Lead records actual current main and candidate SHA, implemented R1 services/routes, migration/flag evidence, decision register and visual polish. Rate-limit fix and subsequent green main CI are established at this baseline; rerun candidate CI after synchronization.
2. In approved isolated environment run npm ci under lead lock, npm run deps:check, npm audit, npm run lint, npm run typecheck, npm run test:ci, npm run build, npm run test:e2e, npm run test:e2e:signed-in (scripts confirmed in package.json at baseline). Isolate both database URLs and external services; no production fixtures/load tests. Include existing auth/returnTo, signup, onboarding, permanent card, RSVP/waitlist, attendance void/restore, crew scope/offline, CMS, data rights regressions. Record actual counts and logs without secrets.
3. R1 bounded synthetic 100k-entry workload per master; record p50/p95/p99, query plans, payload, errors and filter correctness, no production capacity inference. Run section 2/3 checks; record PASS/FAIL/BLOCKED/NOT RUN for each. Deferred rows remain DEFERRED, not passed. Any authorization, false success, quota/data-loss or incorrect attendance defect blocks affected release.
4. Capture section 4 actual browser evidence and owner D16 decision. Report P0/P1 findings before polish. If scoped copy/CSS changes needed, use new isolated ChatGPT PR after latest-main fetch; Claude owns functional fixes. Rerun affected candidate gates after changes.
5. ChatGPT never merges. Report each exact candidate with changed files, CI link and fresh static/logged-out preview or authorized screenshot evidence, then owner reviews in batches. Recheck main divergence and diff. No force or direct main push. #40-45 HOLD; #36-39 DO NOT MERGE. DB-backed preview error is expected, not a functional failure; never connect a preview to DB.
6. After authorized merge verify production deployment READY and matching merge SHA, read-only relevant pages and no regression. Broken scoped change -> targeted revert PR and notify owner; no production mutation testing. Feature activation separately requires owner explicit approval after screenshot review, executed by Claude. Record owner-approved rollout and rollback/disable plan; no flag changes from ChatGPT.

## 6. Evidence receipt template (copy for each actual candidate)

| Field | Current checklist value |
| --- | --- |
| Candidate branch / SHA / base / merge SHA | Not supplied (functional candidate) |
| Main CI after confirmed rate-limit fix | PASS at baseline: run 49963625379; candidate CI separate |
| Local quality / E2E counts and artifacts | NOT RUN |
| Synthetic fixture / permission / data-rights results | NOT RUN |
| Preview deployment ID / READY / exact SHA / reviewer | NOT VERIFIED for integrated candidate |
| Screenshot paths, role, viewport, state, reviewer | NOT COLLECTED |
| D16 owner visual decision / explicit flag activation | PENDING |
| Production deployment lineage / read-only verification | NOT RUN |
| Findings, severity, owner, evidence, retest | Open: responsive contrast coverage and release HOLD |
| Overall integrated R1 readiness | HOLD; not a functional release |

For each matrix ID record status, actual result vs expected, evidence URL/path, SHA, reviewer, WIB time, issue and retest. Keep screenshots and logs synthetic/redacted; attach actual evidence to authorized review, not fabricated output. Owner acceptance statement must identify exact candidate and explicit approval scope; approving this checklist is not approving migration, feature activation, coaching, support or a merge. No new approval or permission inferred.

ChatGPT deliverable is this Markdown index only. No feature execution, protected edits, test runs, CSS changes, production data changes or flag changes. Next required inputs are actual lead-provided R1 synthetic screenshots after visual polish, exact candidate CI and owner review; rate-limit resolution is in main. Do not create further speculative UI work while these evidence gates are blocked.
