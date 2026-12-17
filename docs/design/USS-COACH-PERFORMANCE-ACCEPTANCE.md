# USS Coach and Performance: T0/T1/T2 experience acceptance

Date: 2026-12-16 WIB. Status: proposed engineering handover, not clinical guidance, implemented functionality or release approval.
Original source baseline: `91275068bece0235f2174ea506e1184b58dffe28`. Reconciled source baseline: `6de19a2e9c835a54d0acd7eb68750d9b9bb36d31`. Authority: owner-supplied Master Handover V3.0 sections 2, 5-13, 14-15; owner rules dated 16 December. Use the checked-in V2.0 decision log for current approvals and V3.0 for product detail. R1 screen acceptance is part of this reconciled documentation package (original PR #36).

## 1. Source reconciliation and scope

Main tree contains 1,548 entries, migration 039 race foundation and feature switches; R1 journey modules/routes now exist; training/coaching remain future scope. Actual MY USS route uses app/dashboard/page.tsx, features/member-dashboard/components/DashboardScreen.tsx and DashboardOverview.tsx. Reuse components/dashboard/MemberDashboardShell.tsx and existing shared controls. Control Room uses app/admin/page.tsx and features/cms/navigation.ts. These are read-only integration anchors, not edit targets for ChatGPT. Preserve homepage particle engine, dark Join/Login, Member Card, RSVP, scanner and attendance, and Control Room operations. No new route, navigation, schema, dependency or server logic is implemented here. Local Claude worktrees and rendered private routes are inaccessible; actual feature delivery must be verified against Claude's current source.

This is reconciliation of pre-existing design documentation only, not authorization to start T0 research. D11-D15 decisions above supersede the earlier pending status; coach, doctor and legal gates remain before T1. T1 depends on R1 and T0 approval; T2 depends on validated T1. Coaching must remain optional and independent of community access and support. Do not expose a placeholder training dashboard or enable generation before approval. No production data, actual athletes, or executable external skills are used here.

## 2. T0 approval package (blocking individualized guidance)

| Gate | Evidence required before T1 |
| --- | --- |
| D11 eligibility | All adult members 18+, opt-in and explicit self-confirmation, age/safeguarding check, no individualized plan for unknown age or insufficient baseline. |
| D12 rules | Designated USS running coach signs off rules/templates (AI drafts permitted); in-house USS doctor reviews safety once before T1. Initial road 5K/10K/21.1K beginner-intermediate; no AI coach or trained-AI claim. No arbitrary universal weekly increase or intensity rule. |
| D09/D13 privacy | D09 legal review satisfied for R1A/R1B only; D13 retention policy owner-approved, legal confirmation pending. Purpose, fields, retention, export/erasure and withdrawal; optional wellness and feedback separately consented; no routine staff access to private health or training notes. |
| D14 metrics | Accountable USS owner and three community leads (roles only), definitions/denominators, guardrail thresholds, incident action and review cadence; instrumentation and data coverage first. |
| D15 providers | No integrations or exports for now. |
| D16 design | Compare actual USS shell and proposed layouts using authorized synthetic fixtures; owner review before meaningful composition changes. |

Source registry acceptance: candidate URL and pinned revision, title/path, attribution and license, permitted use, evidence strength/limits, review date, named reviewer and approval state. Draft -> reviewed -> approved -> retired. Only approved immutable policy/template versions may serve plans. Capture versioned evaluation results and rollback/kill switch. No remote instructions, scripts or provider calls in the initial generation path.

The ten coaching/analytics/terrain references in V3.0 section 12 are research inputs, not approved rules. Use barcia and FerroxLabs for onboarding concepts; felixrieseberg and openathlete for calendar UX; TrainingGeeks and zoned for progress/workout structure; walrusquant for validation concepts. TrailPrint-3D, public_sport_science_datasets and sportsdatahq-skills remain discovery/deferred references. Review exact revisions, GPL/AGPL obligations, FerroxLabs file-vs-repo license ambiguity, zoned content attribution and dataset-specific rights before any reuse. IOC load/injury and illness consensus, Foster and Haddad reviews cited in the master are evidence anchors, not universal prescriptions or proof of injury prediction. No source or scientific claim is independently approved by this task.

## 3. Shared USS visual contract

Use existing dark ground/card/text/accent tokens (#070707/#141414/#FFFFFF/#FF3B21), square panels, Impact sparingly and Arial/Helvetica for controls, tabular counts and durations. Dark text on red CTA. Reuse shared controls, visible focus, existing accessible navigation, 52px primary controls, at least 44px preferred targets and 13px caption floor. Desktop panel padding 24px, mobile 16px. No generic SaaS theme, new font or chart library. Member Card stays one interaction away.

Training Today default: list and detail (one decision: next useful workout); compare Status board only if owner prefers overview. Progress default: Classic strip + trend (compare control center); Coach Ops: Status board (compare Monitor grid). Desktop uses existing shell; 7/5 split for main and context where readable, mobile one column and wrapped controls. Status must have words, not only color. Use actual approved assets; do not add hero art or animated operational dashboards. Safety, provenance and important actions visible without hover.

## 4. T1 member screen acceptance (Claude)

| Proposed screen | First-glance question / primary action | Required behavior and states |
| --- | --- | --- |
| Coach onboarding | Is a useful plan possible? / Review my inputs | Explicit coaching opt-in and versioned disclaimer; primary race A and optional B/C priority; recent 4-6 week baseline, longest recent effort, availability, terrain, experience and goal. Unknown distinct from zero; no weight, precise DOB or health history required for basic plan. No compulsory wellness disclosure. Missing/unsupported baseline offers orientation or professional support, never a candidate pretending readiness. |
| Plan candidate | What will I train for and why? / Accept plan | Assumptions, policy/source/template version, lead time, phases and weekly totals, limits and safety outcomes; show alternatives if unsupported; no guaranteed result. Accept explicitly; one active plan; candidate may be rejected or kept unaccepted. |
| Training Today / Calendar | What should I do next? / View workout | Week strip, selected day, next race/local date, current phase, current session, planned duration and effort, upcoming/rest states, planned vs logged summary, pause action. Show rest as intentional, no false missed-workout pressure, no forced catch-up. |
| Workout detail | How do I do this session? / Log workout | Title, rationale, approved source/version, structured warm-up/main/cooldown, effort cues and alternatives, visible contextual safety note. No prescription for unsupported target. Log outcome only after user action. |
| Log and feedback | How did it feel? / Save workout | Completed/partial/skipped/rescheduled, optional actual duration/distance/elevation, RPE 0-10, subjective difficulty, bounded notes; optional helpfulness separately; optional wellness separately consented. Validation and clear recovery on conflict/uncertain response; no duplicate logs or auto-write replay. |
| Pause / withdrawal | How can I stop coaching? / Pause or withdraw | Clearly distinguish plan pause from consent withdrawal; prevent future guidance/processing as approved; completed history and export/erasure governed by retention. Race entries, Member Card and USS runs remain available. |

Proposed member routes from V3.0: /dashboard/races/training, /dashboard/races/training/workouts/[id], /dashboard/races/progress. Candidate subroutes and navigation are Claude-owned proposals. Today module appears on existing overview only with enabled and available data; no duplicate overview.

Draft presentation copy, for qualified/legal review before release: "Training guidance, not medical advice or a guaranteed race result." "We need more recent training information before creating a plan." "Your plan is paused. You can review your next steps." "We could not confirm your workout was saved. Check its status before trying again." These short strings do not replace the full V3.0 disclaimer. Show full approved wording before first plan and on material policy changes, store acceptance version, make it accessible from every training page. Do not claim reviewed resources before approval.

## 5. T2 Performance and adjustment acceptance (Claude)

| Screen | Decision / action | Required acceptance |
| --- | --- | --- |
| Progress | What have I actually done? / Change period | 4/8/12-week scope; actual duration, distance, elevation and completed vs eligible workouts. Grouped planned/actual weekly bars, accessible exact table, history trend, current partial week label, revision markers, data coverage and source. No extrapolation, no injury or readiness score. |
| Adjustment review | What will change and why? / Accept changes | Compare existing and candidate future workouts, reason, policy/version, changes to time/distance/intensity as relevant, keep current or pause. Never silently change plan, auto-intensify or cram missed sessions. Completed history immutable except approved correction history. |
| Coach Ops | Is the system operating safely? / Review exceptions | Restricted aggregate opt-in/active, generation outcomes, policy/source approval coverage, failed jobs, safety blocks, stale sources, queue and pending adjustments. Count safety rule applications, not medical risk. Small-cell suppression per approved privacy policy; no personal logs/notes/health. No ordinary admin or crew access by default. |

## 6. Independent metric oracle (synthetic fixture from V3.0 section 11)

| Metric | Expected |
| --- | --- |
| Eligible planned sessions | 4 |
| Completed / partial / unlogged | 2 / 1 / 1 |
| Planned duration | 160 min |
| Known logged duration | 110 min (40 + 50 + 20) |
| Completion | 2 / 4 = 50% (partial not completed) |
| Known session-RPE load | 40*4 + 50*5 = 410 AU |
| Load coverage | 2 of 3 logged sessions; partial log RPE missing |

RPE missing is not zero, and 410 AU is known subtotal, not full load or a health score. Actual distance/elevation not supplied by this fixture: display unavailable rather than fabricate. Rest/cancelled sessions excluded from completion denominator; skipped/unlogged remain distinct. A partial workout contributes its actual logged values, not planned values. Compare actual vs effective plan history in the same local period, include plan revision markers; do not count overlapping superseded schedules. Test 0 eligible sessions (not a fabricated completion rate), all missing, true logged zero where valid, partial week, delayed data, duplicate/corrected log, timezone boundary, previous-period small base and stale response. Counts and charts must reconcile independently with seed rows; use meaningful axes and text/table alternatives.

North Star proposed by V3.0: monthly distinct active verified members making a meaningful race-preparation action, deduplicated across entry changes, accepted plans and actual logs in Jakarta calendar month. No page views, synthetic accounts or staff-only edits. It is product adoption, not fitness. Metrics: opt-in activation, feedback coverage, privacy incidents, unsafe-plan escapes, unknown writes and latency. Accountable USS owner and three community leads per D14; thresholds require validation. Any confirmed unsafe-plan escape disables affected generation and triggers policy review; confirmed unauthorized disclosure triggers incident response. No raw personal notes or health data in analytics.

## 7. Safety, authorization and durability acceptance

Claude: implement pure deterministic generator and independent validator using approved policy/template/input versions; bounded candidate generation; one active plan per account; explicit acceptance replaces only future schedule. Recheck race revision, eligibility, ownership and opt-in before persistence, including after job waits. No plan on missing required baseline, short lead time or unsupported goal unless an approved lower-risk alternative meets policy. Persistent fatigue/pain/illness pauses intense guidance and suggests professional review; acute concerning symptoms stop workout guidance and direct urgent medical assessment as appropriate. No real-time monitoring, diagnosis or automated clearance. No model dependency in MVP. No automatic escalation of intensity because user rates a workout easy.

Proposed service anchors: lib/coaching, lib/training, features/training, getOwnTrainingOverview, getOwnTrainingCalendar, saveTrainingProfile, requestPlan, getPlanCandidate, acceptPlan, logWorkout, saveWorkoutFeedback, requestPlanAdjustment, pausePlan, getOwnProgress, withdrawCoachConsent, getCoachOpsSummary. Reconcile current conventions, no duplicate profile or route contract. All private reads scoped to current actor, no shared private cache; typed unavailable/insufficient baseline/safety paused/conflict/uncertain result, bounded cursor, expected version and operation identity. No automatic mutation on reconnect. Crew denied coaching ops; separate permission and small-cell review. Staff/partners must never receive private coaching notes/wellness, even through exports or routine super-admin reads. Extend own-data export and erasure under approved retention. No migration number assigned by this checklist.

Synthetic tests: missing baseline/age; beginner and experienced; road/trail; long ultra and short lead; conflicting races/date change; missed/partial/skipped/rest, RPE boundaries and missing RPE; explicit adjustment/pause/withdrawal; safety blocks; stale/duplicate/lost reply; wrong owner, session revoked, direct action denial; consent/data rights and no cross-user data leakage. Qualified reviewers approve safety fixtures and unresolved cases; do not present synthetic tests as clinical efficacy.

## 8. Quality and release handoff

Use V3.0 section 13 proposed workload: 1k and 10k athletes, 100k race entries, 1M and 2.6M logs; 100 concurrent reads and 20 generation burst in isolated synthetic environment. Proposed warm p95 weekly overview <500 ms, interactive page <2s, bounded generation <10s or explicit durable job status. Measure cold/warm p50/p95/p99, pool, query plans, rows scanned, payload, errors, cost and coverage. No production load tests or achieved capacity claim. Aggregate by bounded date ranges and owner, avoid unbounded history; no partition/cache before profiling. Independent generation flag/kill switch preserves existing product and data.

Claude runs exact repository quality/browser gates on integrated candidate and records actual SHA/results, isolated rehearsal, role/privacy and existing community/auth/Member Card/scanner regressions. Capture rendered 390x844 and 1440x900 before/after, plus 320/768/1920 edges, keyboard, screen reader, focus/contrast, reduced motion, 200% zoom, long text, slow network and approved physical devices. Obtain owner comparison of Training Today and Progress layout. Do not invent evidence. No clinical claims, live test writes, or launch before T0 and applicable approvals.

ChatGPT scope in this reconciliation PR: four existing acceptance documents only. External sources are represented from the supplied V3.0 register; no independent scientific/license audit completed. No CSS, application, migrations, CI or environment changes. Review GitHub CI and exact Vercel READY preview before merging; current direct Vercel inspection is blocked and public pages were inaccessible via web retrieval. No runtime screenshot claim. Next: owner/Claude T0 reviewer and policy register decision; review real R1 and training preview when available. For ChatGPT, resolve pending documentation release gates before merge and only make evidence-based permitted changes.

## Binding owner decision overlay (17 December 2026, 10:10 WIB)

- D01-D10 remain approved; D09 legal review satisfies R1A/R1B only. R1 is live with flags OFF per owner; current main 3c4289bfd1c52b1bfc238342ea1492fa3cd1b8c7 contains R1 routes, Race Hub and services. Visual polish is lead-owned and in progress. Enable flags only after owner reviews actual 390/1440 screenshots and explicitly authorizes activation.
- D11 Coach pilot: all adult members 18+, opt-in, explicit 18+ self-confirmation; no individualized plan for under-18 or unknown age.
- D12 rules engine, AI-drafted templates/rules allowed with designated USS running coach sign-off; in-house USS doctor reviews safety rules once before T1. Initial road 5K/10K/21.1K, beginner-intermediate; no "AI coach" or trained-AI claims.
- D13 training data private, staff aggregates only (<5 suppressed); delete 3 months after plan ends or member leaves Coach, member can delete anytime. Legal confirmation pending (same reviewer as D09); verify implementation and legal sign-off before launch.
- D14 North Star per master section 11; accountable USS owner, three community leads (roles only). D15 no integrations/exports for now. S1 still needs separate approval; no new feature release implied. No personal names in repository material.
- R1-B CSV import: imported editions and categories are drafts requiring explicit admin publication; official links unreviewed, existing validation, no fetching; preserve "found in" import audit provenance. R1-C popularity: published editions ranked by active planning + registered USS entries, same eligible cohort as Race Hub, aggregate-only, count shown only at >=5 distinct active members, no profiles/names; both included in owner screenshot review.
- Preview has no DB credentials (owner-confirmed); DB-backed errors are intended. Static/logged-out copy/CSS review only; DB-backed views require authorized synthetic screenshots. Never reuse old Preview links or restore credentials. Main guard 1d3e407 present; rate-limit fix 52edbaf and subsequent main CI passed. Candidate CI and fresh evidence still required. #40-45 HOLD for owner review; #36-39 DO NOT MERGE. ChatGPT never merges.
- Protected race code/screens, admin slot registry, permissions, security, check-in, migrations, grants, config, dependencies and DB remain untouched. Subsequent migrations require isolated rehearsal and explicit owner approval by number; lead alone executes. Earlier observations and proposed defaults below are historical where superseded.
