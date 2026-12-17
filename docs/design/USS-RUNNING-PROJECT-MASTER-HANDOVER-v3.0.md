# USS RUNNING | PROJECT MASTER HANDOVER & EXECUTION SPEC V3.0

> Product requirements: see USS-RACE-TRAINING-MASTER-SPEC.md and its decision log; this file adds ChatGPT lane rules.

## Binding owner update - 17 December 2026, 10:10 WIB

- The checked-in [V2.0 product master](./USS-RACE-TRAINING-MASTER-SPEC.md) and latest explicit owner decisions govern product scope. This update supersedes older instructions and proposal labels in retained sections 0-15. Do not modify V2.0 in the ChatGPT lane.
- D01-D10 remain approved; D09 legal review satisfies R1A/R1B. R1 is deployed with race_journey and race_hub OFF (owner-confirmed); flags ON only after owner screenshot review and explicit authorization. Lead visual polish in progress. Catalog CSV import lands drafts requiring explicit publication; popularity counts are aggregate-only and suppressed below 5 members; no scraping or server-side URL fetching.
- D11: Coach pilot open to all adult members 18+, opt-in, explicit 18+ self-confirmation; no individualized plan for under-18 or unknown age.
- D12: Rules engine; AI-drafted rules/templates permitted only with designated USS running coach sign-off. In-house USS doctor reviews safety rules once before T1. Initial road 5K/10K/21.1K, beginner-intermediate; no AI coach or trained-AI claims.
- D13: Training data private; staff aggregates only, suppress cells <5. Delete 3 months after plan ends or member leaves Coach; member can delete anytime. Legal confirmation pending with the same reviewer as D09. Do not represent retention as implemented or legally cleared until verified.
- D14: North Star per V2.0 section 11; accountable USS owner, three community leads (roles only).
- D15: No integrations or exports for now. Do not infer provider, watch, GPX, partner or training-export approval. S1 still requires separate approval. T1 safety/coach/legal gates remain; D11-D15 decisions do not authorize deployment or expand ChatGPT's lane.
- Preview isolation (owner-confirmed): no database credentials in Vercel Preview; Neon integration Production-only, owner password rotated, per-deployment Neon branches OFF. DB-backed preview errors are expected; never restore credentials or try authenticated pages to work around them. Static/logged-out copy/CSS only; use authorized synthetic screenshots for DB-backed views. Do not reuse old chatgpt preview URLs. Fail-closed guard 1d3e407 is in current main.
- Current review baseline: 3c4289bfd1c52b1bfc238342ea1492fa3cd1b8c7; rate-limit fix 52edbaf and subsequent main CI green (run 49963625379 for this baseline). R1 routes/services present in main, not evidence of activation or completed visual acceptance.
- ChatGPT lane: literal copy, documentation, CSS-only evidence-based refinements via branch + PR; no protected paths. Never touch race journey or race hub code, race pages, lib/races, admin slot registry, permissions, auth/session/security, check-in/scanner/attendance, migrations/grants, env/config, dependencies or database. Roles only; never personal names in new repo material.
- Sync with latest main before editing; no force pushes, no main writes. PRs #36-39 DO NOT MERGE; #40-45 HOLD for owner review. ChatGPT never merges. For each candidate report exact SHA, CI link, changed files and fresh static/logged-out preview or screenshot evidence; owner approves in batches. Never infer approval from CI or a generic go-ahead. Historical preview URLs/READY claims are invalid for current acceptance. No production testing or feature activation.
- Migration 039 recorded applied by lead; subsequent migrations require isolated rehearsal and explicit owner "Approve <number>". Lead alone executes. No database writes or verification by ChatGPT.
- Authorized documentation tasks: R1 bilingual copy deck and Coach consent/disclaimer draft (requires coach, doctor and legal review); no race code edit. No personal names or real member records in new repository files.

**Date:** 16 December 2026 (WIB)  
**Repository:** `ardidwi/ussrunning-web` | **Live website:** https://www.ussrunning.com/  
**Purpose:** single self-contained onboarding document for a new ChatGPT project conversation, with the full product, UI/UX, architecture and delivery specification for coordination with Claude Code.  
**Status:** latest owner working rules are binding. Product architecture, proposed business decisions and release gates remain subject to approval where marked. This is not a grant to implement prohibited code or apply migrations.

## 0. START HERE: owner authority, context and execution scope

This file consolidates the previous Master Spec V2.0, Race Journey V1.0, Race & Training V1.1, Product Experience 2.0 and the design correction, with the latest owner rules for ChatGPT. Read this file with the current repository V2.0 and its owner decision log; earlier generated ZIPs, PDFs, prototypes and separate prompts are not needed to understand the target. The existing repository and its current contracts must still be inspected before editing. The visual blueprints are textual reference designs and not screenshots or a running prototype.

### 0.1 Single authority order

1. Latest explicit owner direction, including the six rules below.
2. Current repository security, data and business contracts; active agent ownership and exact approved UI.
3. Repository V2.0 and its latest decision log govern product requirements and approvals; V3.0 adds ChatGPT lane rules only.
4. External skill references as research and design guidance only.

For ChatGPT's lane, the latest 16 Dec owner rules replace the old K-07 prohibition on remote task branches and the older statement that Claude alone may merge every change. They do NOT expand ChatGPT into a backend developer or authorize migration, configuration or production data changes. Claude remains responsible for backend and functional feature releases. Never interpret the architecture below as blanket permission to edit protected files. If a repository file still states an older rule, record the conflict and apply the latest explicit owner scope; do not rewrite global governance just to bypass a gate.

### 0.2 Owner rules (16 December 2026; scan patterns represented as Unicode escapes)

> USS repo rules for ChatGPT (owner, 16 Dec):
> 1. Work on a branch and open a PR; merge to main only when GitHub CI is green and the Vercel preview builds. Never force push.
> 2. Your lane: copy/text, docs, CSS-only visual changes. Do NOT touch: database/migrations (database/migrations/**), runtime grants, lib/auth/**, session/security code, check-in/scanner/attendance (lib/checkin/**, features/check-in/**), race journey server code, env/config, package.json/dependencies.
> 3. Before editing, pull latest main; Claude Code is working in parallel. Keep commits small, one topic each.
> 4. UTF-8, plain ASCII punctuation in code; scan for the literal characters represented by `\u00E2\u20AC` and `\u00C2` before committing (decode the escapes for the scan).
> 5. No real member data, secrets or emails in commits.
> 6. After merge, check the Vercel deployment is READY; if anything breaks, open a revert PR immediately and tell the owner.

### 0.3 Responsibility matrix (binding for ChatGPT)

| Activity | ChatGPT online | Claude Code / authorized implementation owner |
|---|---|---|
| Repository/source/CI/deployment read-only inspection | Yes, within available connector access | Yes |
| Product requirements, acceptance criteria, UX copy, design specs, documentation | Own scoped work | Coordinate |
| Existing presentation text outside protected paths | Yes, literal text only; preserve code and behavior | Coordinate |
| CSS-only polish in unprotected paths | Yes, scoped diff; avoid protected shared-screen side effects | Coordinate |
| New React/Next routes, JSX composition, navigation, forms, handlers, chart wiring, state, API calls or functional frontend | Review/propose in docs only | Implement |
| Race catalog, R1A/R1B, results, coaching engine, support logic, RBAC, privacy/data rights | Review/propose in docs only | Implement after required approvals |
| Migrations, runtime grants, database writes, production schema rehearsal | No | Owner-approved plan and authorized rehearsal/apply |
| Auth, session/security, scanner, check-in, attendance, offline queue | Read-only review; no edits even for copy in protected code | Implement/fix |
| Env/config, workflow changes, package/dependencies | No | Authorized scope only |
| Scoped GitHub branch / PR / merge | Yes, after gates in 0.5 | Follow coordinated release policy |
| Real member data, secrets, live mutation tests, emails, role changes | No | Only separately authorized, never as routine test |

Allowed work is not determined by file extension alone. Text edits must change presentation strings only, not validation, consent semantics, permissions or logic. CSS must not change behavior (e.g. hide a required control, fake a state, disable focus, change QR geometry or conceal a security warning). Shared styles with auth/scanner effects require a safe narrow selector or referral to Claude. Do not change tests, package manifests, lockfiles, workflow, route/component structure, backend contracts, migration or permission code under the label of a visual improvement. Keep documentation proposals labeled as proposals.

### 0.4 Current project baseline and context

- Latest independently inspected remote main on 16 Dec 2026: [`91275068bece0235f2174ea506e1184b58dffe28`](https://github.com/ardidwi/ussrunning-web/commit/91275068bece0235f2174ea506e1184b58dffe28), commit time 13:00:11 WIB (06:00:11 UTC), `feat(copy): first-event quick wins - Member Card check-in, event capacity, clear RSVP states, Join USS`.
- [GitHub Actions run 49733242230](https://github.com/ardidwi/ussrunning-web/actions/runs/49733242230) was completed successfully for that SHA. [Vercel commit status](https://vercel.com/elevation-junkies/ussrunning-web/FMPeUAugSs7W5Ni1pyfi55LhnKuz) reported success. This is not independent proof of the exact live alias, preview environment or runtime behavior.
- Current tree includes `docs/design/USS-RACE-TRAINING-MASTER-SPEC.md` (V2.0) and migrations through 038. Prior same-day read-only Neon audit reported 038 applied and existing member accounts; protect real user data and treat the live system as production regardless of outdated early-development labels. No personal data is included here.
- Source includes existing public pages, Join/Login dark-on-dark, MY USS, permanent member identity/card, event RSVP, attendance corrections, Event Crew, session security, offline check-in migration and Control Room. Implementation evidence varies by capability; do not infer end-to-end acceptance, production readiness or live event scale from source or CI alone.
- Tree search at the inspected SHA did not show a dedicated Race Journey, Race Hub or training implementation beyond the spec. Recheck before planning or editing; Claude is working concurrently and may have unpushed local work. No new migration number is reserved by this handover. No access to Claude's laptop/worktrees is assumed.
- Reuse `instagramHandle` / existing `instagram_handle`, jersey size and running preferences. Existing member role, admin, super_admin and event_crew remain distinct. Member Card is the permanent identity credential; external race entries are not USS community attendance.
- Read current `AGENTS.md`, `DESIGN.md`, `UX-CONTRACT.md` (if present), `docs/ENGINEERING-ROADMAP.md`, `docs/AGENT-CONTINUITY.md`, current handovers and existing frontend-design/design-review skills before work. Treat checked-in V2.0 and its latest decision log as the product authority; this file adds lane instructions only. Do not edit V2.0 or other files in the scoped handover PR.

### 0.5 Mandatory online PR lifecycle for ChatGPT

1. **Inspect latest main:** fetch current origin/main SHA through authorized tools; inspect branch/PR status, files, recent commits, target ownership, protected paths and current design. On a local checkout, fetch/pull safely without overwriting dirty work. Online, use fresh remote SHA instead of claiming a local pull. Do not claim access to local Claude worktrees.
2. **Choose one topic:** e.g. copy polish in nonprotected public page, documentation consistency or scoped CSS correction. Record target paths, excluded paths and exact before-state. Prefer high-value evidenced defects, not speculative global refactor. If Claude is changing same files, defer or coordinate.
3. **Branch:** create uniquely named task branch (suggested `chatgpt/<topic>-YYYYMMDD`) from current main; no force push, history rewrite, deletion or direct main edit. Use normal commit and PR flow. Keep commits small, one topic each. Do not mix docs and unrelated visual changes.
4. **Review before commit:** verify UTF-8 text; scan changed content for the two exact mojibake patterns specified by owner, replacement character and unexpected encoding; code punctuation ASCII. Check allowlist and full diff, including renamed/deleted files; no PII, member records, secrets or emails. Avoid untrusted third-party scripts/assets, no new dependency or config. Use fictitious synthetic data only when necessary and clearly label it.
5. **Open PR:** description includes goal, base SHA, changed files, scope check, risks, screenshots/QA actually available, and required gates. Verify exact candidate and preview correspond to that PR/head. Do not confuse prior main CI or deployment status with candidate success.
6. **Release gate:** obey the HOLD in the binding owner update above. Once main CI is green after Claude's rate-limit fix, rerun candidate CI. GitHub CI must be green and Vercel PR preview must build and be READY for the exact head; reviewer-confirmed READY is acceptable when tied to the exact SHA. Check relevant read-only preview pages and before/after layout if browser access exists; document unavailable visual checks. Re-fetch main and inspect divergence before merge; if candidate changes or base integration becomes unvalidated, update safely and rerun applicable checks. Do not merge with missing, stale, failed or ambiguous gate evidence. Never bypass required checks, alter CI configuration, or weaken tests to obtain green status. If tool cannot verify readiness, leave PR open and report blocker.
7. **Merge:** only the scoped PR after verified gates, using ordinary merge with expected head SHA where supported. Record merge SHA and actual origin/main. No force push. No DB write, migrations, production env edits, live signups/check-ins or real account changes.
8. **After merge:** verify Vercel production deployment is READY and tied to the merged commit; read-only relevant URL check when permitted. Distinguish commit status, deployment state, exact deployed SHA and live runtime evidence. If a change breaks production, open a revert PR immediately (preserve concurrent changes, use normal revert of the specific merge), tell owner, and do not conceal failure. Revert PR follows normal gates; if blocked, report urgently. Do not claim rollback applied until verified.
9. **Report in the same turn:** branch, base/head/merge SHA, PR URL, files, exact CI and preview/deployment results, actual screenshots, unrun checks, blockers, production/data impact and next task. If a long-running CI is still pending, leave PR open and report its real status; do not promise asynchronous work or imply tests will automatically be monitored. Resume in a later turn when asked.

The owner has authorized this limited branch/PR workflow, not a blanket product rollout. Any protected file needed for a fix becomes a Claude handover item. Do not ask the owner to repeat these six rules or the project brief. Ask only at real product, migration, privacy, coaching-safety or material design decision gates.

### 0.6 Recommended first tasks for the new ChatGPT conversation

| Priority | Allowed work | Evidence / boundary |
|---|---|---|
| PX-0 | Read-only reconcile main, current PRs and latest Claude changes | Compare against section 0.4; list exact file owners, baseline and stale assumptions |
| PX-1 | Public/member copy audit outside protected code | First-event copy was recently improved; don't redo it. Look for remaining technical labels, misleading attendance/pass/capacity language and inconsistencies. Refer auth, scanner or server defects to Claude. |
| PX-2 | Document UI handoff for Race Hub, My Races, Training and Progress | Convert sections 10/11 into screen acceptance checklists, not duplicate spec or new server implementation. Coordinate with Claude's current work. |
| PX-3 | Existing nonprotected CSS polish or newly implemented Race UI CSS | Actual defect with before/after evidence; existing tokens; no shared regressions, no structural rewrite. Only when relevant screens exist. |
| PX-4 | Read-only visual review of Claude's R1A/R1B preview | Record fixture totals, layout, copy and accessibility gaps. Fix only allowed CSS/text. Route functional, permissions, SQL and schema gaps to Claude. |

Avoid redoing approved dark Join/Login, hero, card, scanner and Control Room. A missing Race feature is a functional dependency, not an invitation to create fake dashboards or seed production data. If no safe meaningful edit is ready, deliver a prioritized read-only review rather than a decorative commit.

### 0.7 Reading map

- Sections 1-6: product vision, owner decisions, race catalog, monthly intelligence, coaching, support and privacy.
- Sections 7-9: technical architecture, logical data model, service contracts and access matrix (Claude implementation lane).
- Sections 10-11: design tokens, screen contracts, wireframes, dashboard KPI system, QA.
- Section 12: all thirteen external skill references, evidence and license review.
- Sections 13-15: scalability, release acceptance, testing and roadmap.
- Section 16: one copy-paste command for the new ChatGPT conversation, with execution/handoff boundaries.

---

## 1. Product vision, user journeys and scope

**One crew. One identity. Every run. Every goal.** USS evolves from a community platform into a race preparation and member support ecosystem. Public pages remain premium running editorial; MY USS is a personal sports hub; Control Room is a decision-oriented operational dashboard; Event Crew remains a fast, narrowly scoped check-in tool.

| Product | User value | Boundary |
|---|---|---|
| USS Community Runs | Find, RSVP, join, show permanent Member Card, attendance | Existing USS event domain, unchanged |
| Race Journey / My Races | Record external road/trail race schedule, registration, targets and results | Self-reported, not external registration or USS attendance |
| Race Intelligence / Race Hub | Automatically group member race entries by month/edition; drill into cohort and runner | Authorized staff only; purpose-limited profile |
| USS Coach | Optional plan guidance based on reviewed training rules, assets and baseline | Not professional coach, diagnosis, or guaranteed outcome |
| USS Performance | Training log, feedback, progress and proposed plan revisions | Private by default; missing is not zero |
| USS Race Support | Coordinate booths, products, cheering, photo, race entry benefits | Optional, explicit consent and staff allocation, no guarantee |

- As a member I can choose an existing race edition or propose one with an official source; record distance, discipline, registration status and finish goal; change targets with revision history.
- As an admin I choose a month and immediately see grouped races, runners, categories, official links and support interest without manually creating a shortlist.
- As a member I can opt into a training guide, provide my actual recent training, availability and preferences, review an achievable plan, mark a workout done/partial/skipped, report how it felt, and request a safe revision.
- As a member I can see planned vs completed activity and data provenance. A missed workout is not a failure and must not be automatically crammed into tomorrow.
- As a member I can pause coaching, withdraw optional data consent, export my data, and keep using community features independently.

**Key actors:** member sees and edits their own data; admin and super admin see race-relevant cohort and profile (with separate capabilities); Event Crew has no Race Hub staff access; partners have no direct login or data access in initial release. Owner designates coaching policy reviewers and data/privacy decision owners; routine training data is not a staff privilege.

Member navigation: MY USS → My Races with Overview / Training / Progress / History / Support contextual destinations; do not crowd global nav, keep Card one interaction away. Today’s workout and next race are compact additions to existing overview only when available. Admin: existing Control Room → Race Hub (Calendar, Race detail, Catalog review, Support); separately restricted Coach Operations. No clone of Strava, no external registration/payment, live emergency monitoring, public athlete directory, sponsor ranking, or compulsory wearable integration.

---

## 2. Owner decisions and consolidated business rules

**Requirements from owner:** member race records, road/trail, individual target finish; member Instagram profile; at least a race website or race Instagram source, automatic month/event shortlist for admin + super admin, runner detail, brand opportunities, training guidance, progress, and member feedback. Preserve current approved design. The following implementation defaults are recommendations until accepted; owner approval gates remain.

| ID | Proposed default / decision | Owner gate |
|---|---|---|
| D01 | Instagram profile required for first Race Journey entry; reuse existing handle. Explicit no-account exception, not a fake handle. No effect on login, RSVP, Member Card or old profile completion. | Confirm exception |
| D02 | At least one official HTTPS race website or race Instagram profile/post for new edition; both may be supplied, but at least one is mandatory. Existing approved edition reuses its source. Admin reviews proposals. | Confirm source review authority |
| D03 | Separate race permission and purpose-limited runner DTO for admin/super admin; no unrelated PII or training health data. | Confirm DTO and access audit |
| D04 | Default one active entry per edition; support different categories only with organizer-permitted rule. One durable row per account/category. | Confirm multi-category rule |
| D05 | Planning and Registered are member-reported, not official entry; result verification separate; external race never increments USS attendance. | Default |
| D06 | Support interest off by default, per entry; separate program/partner/field/purpose-specific consent. | Privacy/owner review |
| D07 | Month bucket = published edition's local start date; current month selector defaults Jakarta; category date separate; multi-day edition appears once. Postponed/unknown dates separate. | Confirm semantics |
| D08 | Self-reported results; super-admin verification proposed with evidence/reason/version; no scraping. | Confirm reviewer |
| D09 | Retention, export, erasure, sensitive coaching fields and legal/privacy review. | Required before launch |
| D10 | Manual support selection, explicit offer and quota; no sponsor score or automatic commitment. | Confirm program rules |
| D11 | Coach is opt-in adult-only pilot, age/safeguarding checks; no individualized plan when age/baseline unknown. | Confirm pilot eligibility |
| D12 | Deterministic engine first, approved source/template/policy versions; competent running coach and appropriate medical/privacy review. No trained AI claim. | Approve rules, supported levels/distances, reviewers |
| D13 | Training feedback private, optional product-usefulness feedback separate; no learning from raw personal logs by default. | Approve retention and aggregate visibility |
| D14 | Dashboard North Star, thresholds and review owners defined in section 11; instrumentation before display. | Confirm KPI owners/targets |
| D15 | No provider/model, GPX, watch or partner exports until terms, consent, safety and budget approved. | Separate release gate |
| D16 | Existing approved design wins; alternate layout proposals and rendered screenshots before meaningful composition change. | Approve visual differences |

Do not conflate a pending proposal with a verified catalog item; keep a pending personal draft/status visible. Do not make race recording depend on coaching or support.

---

## 3. Race catalog, official links and member workflow

For a new race edition/proposal require at least one of official website URL or official race Instagram profile/post URL. Both are welcome. Existing catalog entries inherit approved edition links; a member does not repeatedly submit them. A new link suggested for an existing edition enters catalog review; no automatic overwrite. Store original submitted URL, normalized URL, type, source status (unreviewed/verified/rejected/stale), reviewer and reviewed_at; verification means reviewed for provenance, not proof of a member's entry. A series URL may be a reference but edition date and identity need review; different years can share one Instagram account. Do not deduplicate on URL alone. Admin can open links in new tabs safely. Public page is not implied; no scrape, arbitrary HTTP fetch, embedded third-party content, image hotlinking or Instagram credential requests in v1. Validate HTTPS, prohibit credentials, IP literals, local/internal hosts, non-web schemes; Instagram hostname exact allowlist and valid profile/post paths. External links use rel=noopener noreferrer; render as text, escape data. If a future metadata fetcher is approved, isolate outbound traffic, check DNS and redirects against SSRF policy, time/size limits, sanitize, no access to private network. Member Instagram uses existing instagram_handle; separate from race organizer Instagram. Missing/no-account choice remains proposed under D01; do not force Instagram for general membership.

### Catalog and source schema (proposed)
- `race_sources(id, edition_id, proposal_id, kind, original_url, normalized_url, review_state, submitted_by, reviewed_by, reviewed_at, created_at, version)` exactly one parent (edition XOR proposal), FK and uniqueness per parent/kind/normalized URL; parent association fixed except reviewed promotion in a transaction. Use this table as the canonical source; any compatibility projection must derive from it.
- `race_editions` retains local calendar start date, timezone, start/end if available, revision, status (draft/published/cancelled/postponed/archived). Source provenance and change audit required. Category-specific start date/time stored separately when supplied; do not infer it.
- Existing records with no source should be tagged needs review, not deleted, not silently filled. Source gate for new submissions; no change to existing community event requirements.

### Entry, targets, and results

Member selects race -> category -> target -> optional support -> submit. If Instagram absent, inline profile update using existing versioned profile service; accept handle or https://www.instagram.com/<handle>/, normalize to handle on server, reject other hosts/path types/reserved path components; never fetch arbitrary URL server-side. For no-account exception record explicit state separately (not a fake username). Existing handle format and privacy must be reconciled before adding validation. No scrape or ownership claim. Target is required as a choice: exact duration (integer seconds) OR finish-only; no 24h cap. Validate HH nonnegative, MM/SS 0..59, positive total, product max proposed 30 days pending review. Pace = seconds / (distance_m/1000), round to nearest second, carry to minute; labels average incl. stops, not predicted performance. Trail elevation optional, sourced from category not inferred. Select categories by actual distance, allow 42195m and 21097.5m via numeric precision (e.g. numeric(12,2) metres); no floating equality. Date format localized, timezone explicit; no fabricated official dates.

Member entry detail includes self-reported registration status, event link, official event contact handled externally. On cancellation/withdrawal never delete silently; clarify effect on pending support. After event, report result with actual duration, status FINISHED/DNF/DNS, optional overall/category rank and official result link; finish time required only for finished; other states no fake finish time. Preserve target version/history: compare actual against target captured before race start, later edits cannot rewrite historical comparison silently. Proposed result verification is separate from member edits; revised result resets verification. PB computed only from finished results of same discipline+exact distance, provenance shown. For trail, label distance-best and explain courses not comparable; avoid ranking runners based on targets.

**Implementation reconciliation:** `race_sources` is the authoritative set of edition/proposal links; legacy single URL fields in the logical model are optional compatibility projections only, not independent editable truth. Series identity source can be stored separately. Use pending proposal state plus reviewed promotion transaction; no automatic duplicate merging by name or URL. Reuse existing `instagram_handle` for the member and distinguish it from organizer Instagram. Preserve originally supplied target and result evidence, but enforce approved erasure/retention. For exact race distances use numeric metres with sufficient precision, including half-marathon 21097.5m and marathon 42195m. Planned workouts may use integer metres. Integer duration seconds, not SQL time-of-day; show hours beyond 24. Support finish-only as explicit target choice. A target is a wish, not predicted or prescribed performance.

---

## 4. Race Intelligence: automatic monthly shortlist

Canonical cohort = active member race entries linked to approved race editions/categories. Default month is Asia/Jakarta current month; reporting bucket is edition local start date under D07 (calendar date, not created_at, not UTC date). Upcoming means effective race date >= today in race timezone for current/future view; finished/past separate. Use date range `[month_start, next_month_start)`; postponed/unknown dates show separate review queue; cancelled/withdrawn excluded from upcoming active counts. Admin filters year/month, discipline, category, planning/registered, country, source verification, support interest. Unknown data is not zero. Show date and timezone when known. Race status is self-reported unless separately verified; never equate to USS attendance.

### Metric definitions
| Metric | Exact meaning |
|---|---|
| Upcoming editions | distinct approved edition IDs in selected range with at least one eligible active entry, not cancelled/archived |
| Unique runners | distinct account IDs across eligible entries |
| Race entries | count of distinct eligible entry IDs; one athlete can have several entries |
| Registered | entries with member-reported registered status |
| Planning | entries with member-reported planning status |
| Support interest | eligible entries with explicit current interest, NOT partner sharing consent |
| Needs review | pending proposals, missing source, date conflicts, suspected catalog duplicates; separate from confirmed shortlist |

Default shortlist sort: race date ascending, then edition id. Alternate sort: registered runner count desc, date asc, id asc. No automated individual selection or ranking by health, Instagram followers or target performance. Show support opportunity card with aggregate interested runner count, days until race, link verification and open program status; no promises or automatic partner outreach. Click edition → categories and runner list → purpose-limited runner detail. Include approved sources, targets, current race status, public-facing handle as authorized and optional support interest. Do not join full member or training data to admin list. Use existing permission/audit patterns and cursor pagination. For month with zero entries show meaningful empty state and current review queue; unavailable source or query shows separate retry state.

### SQL/service shape
Server action `getRaceHubMonth({year,month,filters,cursor,limit})` validates permissions on server, derives actor from session, bounds limit (default 25, max 100), validates cursor scope, uses one set-based aggregate over filtered edition/category/entry joins (no N+1). Separate `getRaceEditionCohort`, `getRaceRunnerDetail`, `getRaceReviewQueue`. Return only allowed fields; use no-store for private data. Index candidates: edition(local_start_date,id) partial for active catalog, categories(edition_id,id), entries(category_id,status,account_id), entries(account_id,updated_at,id), sources(edition_id,review_state). Confirm via EXPLAIN on synthetic realistic data; aggregate before paginating; compute distinct counts across entire filtered month not just page. Prefer live SQL initially; if proven slow use versioned aggregate snapshot with event-driven invalidation and freshness indicator. Do not persist duplicate shortlist rows unnecessarily.

**Reporting reconciliation:** The base cohort is eligible, non-withdrawn planning/registered entries for approved editions; headline registered count is separately filtered, not the same as all entries. Label unique runners as unique across eligible entries or explicitly “Unique registered runners” if that filter is active. Do not call planning members confirmed participants. Active-account eligibility and historical reporting status must be explicit; excluded/ineligible counts are separate and authorized. Date boundaries for races use edition local date, not device time. On current month Upcoming only excludes elapsed local dates; past toggle includes elapsed rows without labelling them upcoming. Sort default chronological; optional most registered and support-interest views use transparent count-based order, not individual ranking. Source links on cohort cards and drill-down come from reviewed catalog; unreviewed links labelled and confined to review workflow. Every filter and KPI uses the same predicate and as-of snapshot; no separate stored manual shortlist. Revalidate after writes, catalog approval, postponement and withdrawal. Provide scoped linkable URL/filter state, back navigation, and explicit stale/retry states.

---

## 5. USS Coach: safe rule-based planning and performance

Position as **digital training guidance**, not a certified coach, diagnosis, individualized medical advice, a validated injury prediction system or guarantee of finish time. Do not use “trained AI” unless a real training/fine-tuning process, provenance and validation exists. Initial version is a versioned rules engine and curated workout library; optional model only for constrained explanation after separate approval. GitHub SKILL.md is agent instructions, not a trained model or clinical evidence. No live download/execution of remote skills in member requests.

### Onboarding (opt-in; adult-only pilot proposed)
Select primary race (A goal); other races B/C with lower priority and recovery spacing, not competing full plans. Ask for current comfortable distance/duration, recent actual weekly distance and minutes (last 4–6 weeks, distinguish unknown from zero), longest recent session, recent race/test result if available, training days, preferred long-run day, time budget, rest days, terrain/hills available, road/trail experience, strength equipment, goal (finish/target/PB), constraints and willingness to share optional data. Do not require weight, exact DOB, HRV, injury history or location tracks to use basic plan. If sensitive wellness/pain information is collected, obtain separate clear consent, limit fields and access, no free-text medical diagnosis fields by default. If baseline absent, request logs or offer general beginner orientation; never infer fitness from member status, race target, age/gender or Instagram. If under 18 or age unknown for this pilot, no individualized plan until approved age/safeguarding policy. No race time goal treated as safe achievable prescription.

### Plan generation
1. Validate ownership, active membership, opt-in/disclaimer version and current race revision.
2. Create immutable input snapshot (only necessary normalized fields), including evidence coverage and chosen policy version. Derive weeks remaining using athlete timezone (default Asia/Jakarta). Support race date changes, insufficient lead time, multiple races, unavailable training history.
3. Select reviewed templates by discipline, distance band, experience and time budget; road focus on duration/effort or validated paces; trail on time-on-feet, effort, terrain, ascent/descent practice and recovery, not flat pace alone.
4. Generate candidate training blocks (base/build/specific/taper/recovery as appropriate), sessions (easy, long, rest, strength, mobility, hills, tempo/interval where suitable); no forced universal cycle or intensity distribution. Define warm-up/main/cooldown and effort cues in library. No maximal effort for unassessed runners. Avoid increasing intensity and volume together without reviewed policy. Rules and caps must be approved by qualified reviewer, not arbitrary GitHub heuristics.
5. Safety validator rejects unsafe, incomplete or inconsistent plans: excessive jumps against known baseline, inadequate rest, conflicting races, inappropriate intensity, impossible time schedule, acute symptoms/pain flags. If too little preparation time or target unsupported, explain uncertainty and propose lower-risk alternative, deferral or professional advice; do not compress training to make target happen.
6. Show preview with assumptions, limitations, planned totals, reasons and version. Member explicitly accepts. One active plan per athlete; new revisions replace future sessions only, completed history immutable. Pause/restart controls and optional iCal export.

### Feedback loop
Workout detail → completed / partial / skipped / rescheduled → actual duration/distance/elevation (optional), session RPE 0–10, perceived difficulty, notes (bounded optional), feedback rating (helpful/too easy/too hard), reason (time/weather/recovery/other). Separate private wellness flags from general product feedback. Mark unavailable HR and GPS as missing, never zero. Capture source (manual/import), measured vs self-reported, timestamp, timezone, idempotency key and version. Allow corrections with audit trail. No pressure to log pain or metrics. Never auto-increase intensity merely because a member rates a workout easy. Adaptation request triggers conservative proposal, not silent mutation; changes visible before acceptance, reason codes, cancel/revert future schedule; missing sessions not crammed. Persistent fatigue, pain, illness → pause intense guidance and encourage appropriate professional review. Chest pain, fainting, severe breathlessness or other acute red flags → stop workout, seek urgent medical assessment/emergency assistance as appropriate; no automated return-to-sport clearance. Product does not monitor member in real time.

### Progress UX and metrics
Weekly plan vs completed duration/distance/elevation, workout completion count (completed sessions / scheduled eligible sessions, excludes cancelled and rest), training consistency, session-RPE load = actual minutes × reported RPE in arbitrary units if both known, source coverage and trend. No fitness score or injury probability from sparse data. Show planned vs actual in same units, actual race vs target only for comparable category, self-reported vs verified. For missed training: neutral language, invite adjust; no leaderboard or public comparison. Show last 4/8/12 weeks, empty vs missing data, partial weeks, and plan revision markers. Do not label load trends as diagnosis or automatically predict readiness. Optional watch imports later require separate approved consent, provider terms and scoped token storage; manual first.

---

## 6. Brand support workflow, privacy and data rights

Admin creates program for a published race edition, existing partner, benefit, pickup/booth and quota. View registered participants who opted into interest; support selection manual, based on legitimate program criteria, no automatic profiling or leaderboard. Invite individual member; terms specify benefit, deadline, fields shared and partner. Member accepts/declines; consent to partner sharing separate from marketing and accepting product; if data is necessary explain exactly why and provide an alternative if practicable. No prechecked consent. State transitions invited -> accepted/declined/expired/cancelled -> fulfilled; allocation policy reserved on acceptance (proposed) so invite does not promise inventory; expired/declined release. Program cancellation notify impacted members via existing outbox if approved. Booth check uses staff authorization and entry/offer lookup, NOT Member Card as standalone redemption credential; no new public QR in MVP. Optional approved export only for accepted, active consent; aggregate report by distance/size and expected quantity, suppress small groups if reidentification risk. Partner sees only agreed fields, no database access. Withdrawal blocks future sharing; cannot guarantee recall of previous lawful transfer; audit and follow retention/legal workflow. Final report allocated vs fulfilled vs remaining; no commercial promises.

### Privacy and retention
Reuse existing privacy/data-rights workflow: include own race entries, results, proposals, support offers and consent in data export; inspect current erasure routines and FK blockers; anonymize/minimize or delete per approved retention, preserve lawful audit with no unnecessary identity. Do not rewrite old migration 026 or break existing 036 crew retention; race records are separate. Legal and product approval for retention schedule (proposed rejected proposals 90 days, operation receipts 30 days, support records 12 months after program closure subject to obligations; member race portfolio while account active + existing deletion policy). Dry run counts before deletion; no auto-delete on initial release. Separate marketing consent. Do not use Instagram absence to suspend or deactivate member. Store actual user input only as needed; no PII in synthetic fixtures, screenshots or handover.

| Scenario | Required response |
|---|---|
| no races | Empty with Browse race catalog / Add a race; no fake totals |
| missing catalog | Submit proposal; pending status, no duplicate canonical event |
| network drop | Keep safe form input in session/component memory; no auto write; reconcile saved result |
| session expiry | sign in with safe return; no credentials/PII persisted in URL |
| permission revoked | deny current action, clear staff view data, no cross-role cache |
| stale target/result | conflict notice and explicit reload/edit merge |
| date/category changes | clear impact and confirm new facts; preserve history |
| data unavailable | distinct unavailable states, counts not 0 |
| unsupported Instagram | field error with accepted format; no fake verification |
| support quota exhausted | offer no longer available, no misleading accepted state |

### Training privacy
Member owns personal plans/logs/feedback; admin and super_admin see race data permitted by Race Hub. No routine access to individual wellness/pain, private coaching notes or health history, even for super_admin; any future exceptional access requires separately defined purpose/authorization, audit and policy. Coach operations sees aggregate usage, generation failure and rule versions without personal health data; small-cell suppression proposed for aggregate feedback. Brand gets consented race support data only, never training health data or coaching feedback. Crew gets no Race Hub/Coach operations permission. Separate permissions `races.read`, `races.manage`, `coach.policy.manage`, `coach.ops.read` candidates; own access via verified account + owner guard. Data retention and privacy review before release, in particular sensitive data and applicable UU PDP obligations; no legal compliance claim. No individual sponsor suitability score. Audit metadata without raw URLs containing secrets, feedback or sensitive details. Keep optional coaching independent of membership and brand consent.

Use field-level purpose limitation even for super admin. Do not add sensitive coaching fields to regular member DTOs, race staff projections, sponsor exports, logs, telemetry or searchable text. Provide separate restricted access/retention review for sensitive signals; no routine admin or sponsor access. Separate consent versions for coaching, optional health/wellness data, product feedback and partner sharing; distinguish refusal from missing data. Withdrawal stops future processing/sharing as applicable; preserve necessary records only according to approved policy. Export/erasure must cover all new tables, version snapshots, receipts, jobs and private media. Historical audit must not become an undeletable copy of PII. No legal compliance claim; obtain applicable UU PDP/legal review before real use.

---

## 7. Unified technical architecture and module ownership

**Implementation ownership:** the architecture and file paths below describe the complete product target, not permission for ChatGPT to implement server code, routes, navigation, schemas or configuration. Claude owns new functional modules and all changes outside the copy/docs/CSS-only lane. ChatGPT may document contracts and review source read-only.

Keep the existing Next.js/TypeScript and Neon PostgreSQL modular monolith. Reuse current auth, session cutoff, re-authentication, account identity, media, CMS, server actions, RBAC, audit, outbox and scheduled jobs. No new auth provider, microservices, separate database, search engine, broker, CDN script or AI dependency by default. Route/page shells are not authorization. Feature flag checks are server-side; use distinct switches for races, results, coach generation, adaptations and support. Default off until approved. Existing product remains usable while optional features disabled.

```mermaid
flowchart TD
  M[MY USS: races, training, progress] --> A[Typed reads and actions]
  H[Control Room: Race Hub / Support / Coach Ops] --> A
  A --> G[Feature flag + current session + ownership / permission]
  G --> R[Race catalog, entries, results]
  G --> T[Training profile, plans, workout logs]
  G --> S[Support programs, offers, consent]
  T --> P[Pure deterministic plan generator]
  K[Reviewed sources, template and policy versions] --> P
  P --> V[Independent safety validator]
  V --> T
  R --> D[Parameterized repositories and transactions]
  T --> D
  S --> D
  D --> N[(Neon PostgreSQL)]
  D --> I[Existing accounts, profiles, audit and data rights]
  D --> O[Durable notification outbox / approved jobs]
  O --> J[Existing scheduler and provider]
```

- `features/race-journey/{api,components,model,styles}`: member list/form/detail/history.
- `features/race-hub/{api,components,model}`: staff dashboard, edition participants, runner detail, catalog.
- `features/race-support/` release S1; share domain DTOs, not staff UI.
- `lib/races/{types,validation,errors,policy,service,repository,actions,queries}.ts`; separate support service/repository; tests follow actual repo patterns.
- `app/dashboard/races/page.tsx`, `new/page.tsx`, `[entryId]/page.tsx`: route shells, permission-safe metadata and server loads.
- `features/cms/navigation.ts`, `features/permissions/model.ts`, `app/admin/page.tsx`, `components/dashboard/MemberDashboardShell.tsx`, `lib/authz/permissions.ts`: minimal integration; review exact paths and overlap with current UI work.
- Existing profile service and data-rights integration; no second profile, no writes to `uss.events`, `event_registrations`, `event_passes`, `check_ins` or offline queue.
- Add `features/training/{api,components,model,styles}`, `lib/coaching` (pure planner, safety validator, source registry), `lib/training` (profile, plan persistence, log, feedback, adjustment, queries), and restricted Coach Ops. Paths are proposals; match actual conventions. Do not insert business policy into CSS or client component state.
- Candidate routes `/dashboard/races/[entryId]`, `/dashboard/races/training`, `/dashboard/races/training/workouts/[id]`, `/dashboard/races/progress`; use static segment precedence and safe returns. Admin `?module=races&view=...`, `?module=race-support`, `?module=coach-ops`; minimal changes to navigation, authz and shell. Never grant by hiding/showing UI.

Reuse Next.js server actions, existing Neon PostgreSQL `uss` schema, active verified account guards, session cutoff, RBAC and audit/logging. Modular monolith first. UI → typed actions → authorization/input validation → race/training services → repositories → PostgreSQL. No separate auth or microservice; no generic health DTO in existing member directory. Candidate modules `features/race-journey`, `features/training`, `features/race-hub`, `lib/races`, `lib/coaching`, `lib/training`; reconcile current repo before naming. Keep UI presentation separate from planning engine (pure deterministic TypeScript functions). Use existing background job convention only after lead approval; no unrestricted cron or provider writes. Plan generation may be synchronous for bounded horizon if measured fast; otherwise durable jobs (`coach_plan_jobs`) with unique request keys, lease expiry, bounded retries, cancellation and status; worker rechecks opt-in and race revision before commit. Persist candidate once; do not generate on every view. Use current account context for every private action; no client-supplied account authority. Optional model adapter behind interface, output schema validation and policy checks; no tools/DB access for model, no raw personal data without approved processor agreement, no medical advice, no model training on member feedback without separate informed opt-in. If model unavailable rules still work. No external network dependency in initial training guidance.

**Operational contracts:** no model or skill executes remote code at runtime. Compute approved plan candidates once per input revision, not every render. Use durable job only if profiling shows sync unsuitable, with bounded lease, retry, cancellation and permission/consent/race-version rechecks immediately before commit. Existing outbox handles approved notifications. Do not store raw health data in job payload logs. Optional constrained model explanations only after independent review; schema-validate, guard with same policies, no unrestricted database/tool access, deterministic fallback.

---

## 8. Logical database model and constraints

**Claude-only implementation:** all logical entities, constraints, SQL, grants, rehearsals and migration steps in this section are proposed architecture. ChatGPT must not create or modify migration files, execute SQL writes or change grants.

UUID PK for domain IDs; account IDs FK to existing `uss.accounts`. Use consistent `created_at`, `updated_at`, optimistic version, archived/withdrawn state where necessary. Time: timestamptz UTC for audit, race local `date` + valid IANA timezone, optional published start instant. Status enums/check constraints per repo conventions. Scope indexes to actual queries. Database restrict/erasure routine must align with existing lifecycle and audit guards, not blanket CASCADE. All migrations additive, granted narrowly to runtime roles. Test in PGlite and isolated QA before owner-approved production apply. No arbitrary edits to applied migrations.

| Entity | Critical fields, constraints and ownership |
|---|---|
| race_series | id, canonical_name, organizer_name (optional), normalized identity, series_reference_url (optional), archived_at; staff-owned identity; same named races in different places can differ. |
| race_editions | id, series_id, edition_label, local_start_date (required for dated published editions; unknown date review state permitted), local_end_date nullable, timezone, country_code, city, venue, source references via race_sources, status draft/published/cancelled/postponed/archived, version. Unique staff-reviewed edition key; prevent duplicates with normalized lookup + explicit review, not blind name equality. |
| race_categories | id, edition_id, category_label, discipline road/trail, distance_m numeric(12,2)>0, elevation_gain_m nullable >=0, category_start_date optional, cutoff_seconds optional, state; unique edition/category key; do not mutate distance after entries without reviewed revision. |
| race_proposals | id, submitted_by, candidate name/date/location/category; sources via race_sources, normalized candidate key, state pending/accepted/rejected/merged, mapped category_id, reviewed_by/at/reason; private to proposer & staff. Concurrent approval idempotent. |
| race_sources | id, edition_id XOR proposal_id, kind website/instagram, original_url, normalized_url, review_state unreviewed/verified/rejected/stale, submitter/reviewer, timestamps, version; exactly one parent, unique(parent,kind,normalized_url); reviewed promotion only, no duplicate URL truth. |
| race_entries | id, account_id, edition_id, category_id, state planning/registered/withdrawn, target_kind duration/finish_only, target_seconds nullable, goal optional enum, support_interest bool default false, version, timestamps; composite FK(category_id,edition_id), unique(account_id,category_id); enforce one active entry per edition by partial unique index if D04 approved; preserve withdrawal history and reactivation via versioned update. |
| race_target_revisions | id, entry_id, old/new target, changed_at, actor, reason/context; append only as applicable; freeze benchmark at published start with latest prior valid revision. |
| race_results | id, entry_id UNIQUE, outcome finished/dnf/dns, actual_seconds positive iff finished, ranking/category_size optional valid, evidence_url nullable, provenance self_reported/verified, verified_by/at, version. Verification tied to result version; updates reset. |
| race_result_reviews | id, result_id, reviewed_version, actor, evidence reference, decision, reason, timestamp; audited append-only verification history. |
| member_race_preferences | account_id PK, instagram_state unprovided/provided/no_account (handle lives in existing profile), optional support preferences; no duplicate handle. Add only if required after existing profile inspection. |
| support_programs | id, edition_id, partner_id (existing partners FK after schema check), name, type enum product/booth/cheering/photo/entry/other, description, quota_total, starts_at, ends_at, status draft/open/closed/cancelled, version. No payment in scope. |
| support_offers | id, program_id, entry_id, status invited/accepted/declined/expired/fulfilled/cancelled, reserved quantity, expires_at, version; unique(program_id,entry_id); constrain entry edition to program edition via composite references or validated transaction. |
| support_consents | id, offer_id, account_id, partner reference, purpose, allowed field keys, versioned notice, accepted_at, withdrawn_at, expires_at; append grant/withdraw events. Access check active and unexpired on every export/share. |
| support_fulfillments | id, offer_id, operation_id unique, actor, quantity, method/pickup ref (non-secret), fulfilled_at, adjustment reason; append history and reconcile count; duplicate request safe. |
| race_operation_receipts | actor, domain, operation_id, request_fingerprint, result reference/status, expires_at per policy; unique actor/domain/id; use only where existing idempotency cannot cover, never store entire request/PII. |

Relations: series 1:N edition 1:N category; account N:M category via entries; entry 1:0..1 result, 1:N revisions/offers; edition 1:N programs; program 1:N offers; offer 1:N consent events and fulfillment records. Use actual `partners` model; no new brand duplicate table without review. Pending proposals do not create accepted catalog or race participation counts. On approved proposal, atomically map proposal and create/reconcile the proposer's entry (or ask them to confirm category/target if ambiguous). On merge, resolve duplicate member entries explicitly, preserve IDs/redirect aliases, audit before/after, never silently overwrite user result. Cancelled edition becomes read-only for new entries, preserves history and triggers offer cancellation/review; external race date changes invalidate stale versions and prompt members to review goals. Keep no official registration credential.

### Training entities
| Entity | Core fields / invariants |
|---|---|
| `athlete_training_profiles` | account_id PK/FK, timezone, recent training baseline and availability, preference JSON with schema version, consent ref, optimistic version; no duplicated identity |
| `training_goal_links` | account_id, race_entry_id, priority A/B/C, active state; composite FK validates same account; one primary goal at a time |
| `coach_sources` | provenance and rights registry above |
| `coach_policy_versions` | immutable approved rules, source references and version |
| `workout_templates` / `workout_template_versions` | discipline, level, effort and session blocks, approved source refs, parameter limits |
| `training_plans` / `training_plan_versions` | owner, goal entry, status, input snapshot ref, policy version, created/accepted times; one active plan per account (partial unique index) |
| `planned_workouts` | plan version, local date/timezone, type, planned duration/distance/elevation, effort range, template revision, schedule state |
| `workout_logs` | account_id, planned workout optional, performed_at, actual units, source, status, idempotency key; composite ownership FK; one current completion per planned workout, revisions audited |
| `workout_feedback` | log id/owner, RPE nullable 0–10, subjective difficulty, helpfulness, optional bounded notes, version; no forced sensitive fields |
| `training_safety_checkins` | separately scoped minimal flags, consent, restricted policy, retention; no free medical narratives by default |
| `plan_adjustment_requests` | owner, prior version, trigger reason, status, candidate version, explicit acceptance, idempotency |
| `coach_consents` | account, purpose, version, granted/withdrawn timestamps; separate from brand and marketing |
| `coach_plan_jobs` | optional bounded durable job queue, actor, input hash, lease and failure code; no raw health info in logs |

Use UUIDs/appropriate existing types; distances integer metres, elevation integer metres, durations integer seconds (supports >24h), RPE validated, timezone IANA, local dates for scheduling; UTC timestamptz for actual events. Explicit NULL vs zero. Checks for finite bounded values, foreign keys, unique operation keys, transaction + optimistic expected version. Plan acceptance and active-version switch atomic. Immutable history of completed workouts; approved edits create revision. No permanent storage of unbounded free-text prompts or raw health logs. Data deletion/export and retention integrated into existing data rights; do not retain unnecessary snapshot personal data in append-only logs. Restrict runtime grants, migrations additive only. Index account/date/id, goal entry/active, plan/version/date, log/owner/performed_at, pending jobs/next_attempt; cursor bounded with stable key. Use server-side weekly aggregations; lazy load detailed charts; no full history fetch on MY USS. Benchmark before caching private data; no shared user cache.

### Relationship map
```mermaid
erDiagram
  ACCOUNTS ||--o{ RACE_ENTRIES : owns
  RACE_SERIES ||--o{ RACE_EDITIONS : contains
  RACE_EDITIONS ||--o{ RACE_CATEGORIES : contains
  RACE_EDITIONS ||--o{ RACE_SOURCES : references
  RACE_PROPOSALS ||--o{ RACE_SOURCES : proposes
  RACE_CATEGORIES ||--o{ RACE_ENTRIES : selected
  RACE_ENTRIES ||--o{ RACE_TARGET_REVISIONS : tracks
  RACE_ENTRIES ||--o| RACE_RESULTS : reports
  RACE_EDITIONS ||--o{ SUPPORT_PROGRAMS : hosts
  SUPPORT_PROGRAMS ||--o{ SUPPORT_OFFERS : issues
  RACE_ENTRIES ||--o{ SUPPORT_OFFERS : receives
  SUPPORT_OFFERS ||--o{ SUPPORT_CONSENTS : authorizes
  SUPPORT_OFFERS ||--o{ SUPPORT_FULFILLMENTS : records
  ACCOUNTS ||--o| ATHLETE_TRAINING_PROFILES : opts_in
  ACCOUNTS ||--o{ TRAINING_PLANS : owns
  RACE_ENTRIES ||--o{ TRAINING_PLANS : goal
  TRAINING_PLANS ||--o{ TRAINING_PLAN_VERSIONS : versions
  COACH_POLICY_VERSIONS ||--o{ TRAINING_PLAN_VERSIONS : governs
  TRAINING_PLAN_VERSIONS ||--o{ PLANNED_WORKOUTS : schedules
  WORKOUT_TEMPLATE_VERSIONS ||--o{ PLANNED_WORKOUTS : defines
  ACCOUNTS ||--o{ WORKOUT_LOGS : records
  PLANNED_WORKOUTS o|--o{ WORKOUT_LOGS : links
  WORKOUT_LOGS ||--o{ WORKOUT_FEEDBACK : receives
```
This is a logical ERD; sources have mutually exclusive edition/proposal parents (not both); support consent and workout-log revision cardinality are governed by approved constraints. No executable SQL migration is authorized here. Design FK/lock order, current-row uniqueness, triggers, permissions, existing erasure integration, reviewed rollback and synthetic rehearsal before reserving migration numbers. No change to existing check-in, registration or member ID invariants.

---

## 9. Typed service contracts and access matrix

**Claude-only implementation:** API names, permissions and DTOs are contracts for coordination and review. ChatGPT does not add server actions, role mappings, security code, route handlers or functional client logic.

Prefer existing server action interfaces; examples are proposed typed contracts, not endpoints to deploy. Responses discriminated union `{ok:true,data:...}` or `{ok:false,code,fieldErrors?,reference?}`. Use stable errors UNAUTHENTICATED, REAUTH_REQUIRED, FORBIDDEN, NOT_FOUND (same response for inaccessible records), INVALID, PROFILE_REQUIRED, CONFLICT, DUPLICATE_ENTRY, CATALOG_PENDING, EDITION_CANCELLED, QUOTA_FULL, OFFER_EXPIRED, CONSENT_REQUIRED, RESULT_UNCERTAIN, UNAVAILABLE. Never echo SQL or stack. Private reads no-store; server validates input length, UUID, page cursor, dates, enum, URL, duration, timezone, version; filters allowlisted. Page size default 25/max 100; return opaque cursor bound to filter/actor and stable `(local_start_date,id)` or `(sort_key,id)`.

| Operation | Actor | Input / output |
|---|---|---|
| listOwnRaces | active verified self | view/status/date range/cursor -> own entry summaries + next cursor |
| searchRaceCatalog | eligible member | q, discipline, date range, cursor -> published edition/categories minimal DTO |
| addOwnRace | self | categoryId, targetKind/seconds, goal, registrationState, interest, operationId -> entry summary |
| proposeRace | self | bounded catalog candidate, required official source(s), desired target (if draft), operationId -> proposal status |
| updateOwnEntry | self | entryId, expectedVersion, changes, operationId -> fresh entry |
| readOwnRace / withdrawOwnRace | self | entryId (+ version for withdraw) -> owned detail / explicit state |
| submitOwnResult | self | entryId, expectedVersion, outcome, time, rank, link -> self-reported result |
| getRaceHubMonth | races.read | local month/year, discipline, category/status/search, source/interest/country, cursor -> aggregated counts + edition cards |
| getRaceEditionCohort | races.read | editionId, filters, cursor -> categories/counts + minimal participant DTO |
| getRaceRunnerDetail | races.read | authorized runner/entry context -> purpose-limited profile+paginated race history; log access |
| moderateCatalog | races.catalog.manage | proposal/version/decision/reason -> canonical IDs; transaction |
| verifyResult | races.results.verify | resultId/version/evidence/reason -> reviewed result; reauth |
| manageSupport / sendOffer | races.support.manage | edition/program/entry/version/operationId -> program/offer |
| respondToOwnOffer | self | offerId/version/accept-or-decline, separate consent receipt -> state |
| recordFulfillment | races.support.manage | offer/version/opId/quantity -> auditable fulfillment |
| exportSupportData | races.support.export + reauth | program + purpose + allowed field projection -> bounded approved export; audit; no data if consent missing |

### Permission matrix
| Permission | Member | Admin | Super admin | Event crew (staff role only) |
|---|---|---|---|---|
| own race list/edit/results/offers | own | own | own | none unless own member permission |
| races.read | no | yes | yes | no |
| races.catalog.manage | no | proposed yes | yes | no |
| races.results.verify | no | no by default | proposed yes | no |
| races.support.manage | no | proposed yes | yes | no |
| races.support.export | no | no | proposed yes, reauth/approval | no |

New permission strings proposed, require code-owned policy and SQL checks plus current role recheck after lock waits. Member access derives from session, not requested account ID. Additive roles must not accidentally turn crew access into admin access. Staff profile projection: display name, USS Member ID, approved avatar only when existing policy permits, Instagram link, race disciplines, relevant goals/history, support interest, jersey size only in accepted program context. No contact/emergency info, DOB, full account details, barcode, raw storage key, provider IDs, or private export. Mask/log as required. No public roster, no partner scraping. No raw URL in logs, don't render unsanitized HTML. Use `rel=noopener noreferrer`, HTTPS validated links; Instagram URLs generated from validated handle. No server HTTP fetch of member-submitted URL. Rate-limit proposal, search, detail, exports and writes with existing policy (measure and tune, fail closed where required). Reuse session cutoff/idle/reauth. GDPR/UU PDP obligations require owner/legal review, not implied compliance.

### Training service contracts
`getOwnTrainingOverview`, `getOwnTrainingCalendar(range,cursor)`, `saveTrainingProfile(expectedVersion,patch)`, `requestPlan(goalEntryId,operationId)`, `getPlanCandidate(id)`, `acceptPlan(id,expectedVersion,operationId)`, `logWorkout(workoutId,actual,operationId,expectedVersion)`, `saveWorkoutFeedback(logId,patch,expectedVersion)`, `requestPlanAdjustment(planId,reason,operationId)`, `pausePlan`, `getOwnProgress(period)`, `withdrawCoachConsent`. Typed result codes: `INSUFFICIENT_BASELINE`, `SAFETY_PAUSED`, `CONSENT_REQUIRED`, `GOAL_CHANGED`, `CONFLICT`, `RESULT_UNCERTAIN`, `UNAVAILABLE`; reconcile before retry. Never mutate on GET or replay automatically on reconnect. Jobs and calls scoped to owner. Catalog and shortlist contracts in sections 3 and 4.

Additional read contracts: `getRaceReviewQueue`, `getRaceCatalogDetail`, `getCoachOpsSummary` (aggregate only), `getApprovedWorkoutTemplate`. Policy and source approval require distinct restricted permissions (`coach.policy.manage`, `coach.ops.read` proposed). Ordinary admin and event crew get neither by default. Super admin governance does not imply private athlete-health access. `races.read`, `races.catalog.manage`, `races.results.verify`, `races.support.manage`, `races.support.export` are proposed explicit permissions, not existing authority; apply server and database guards with tested revocation and re-authentication. Every public/private projection and cursor must be purpose scoped. Use one canonical service name per operation; do not implement duplicate aliases just because earlier notes used different names.

---

## 10. Design system, screen designs and visual direction

**Evolution, not replacement.** Existing approved Join/Login dark-on-dark, home particle animation, Member Card, event scanner, Control Room and original assets must be preserved. Capture actual 390×844 and 1440×900 before/after screenshots; classify KEEP / REFINE / NEW. New screens do not imply rewriting existing screens. Keep existing typography and square panels; actual USS logo and approved CMS media replace text-only wordmark and abstract art in the demo. No new font or UI dependency. English product copy; this specification uses Indonesian/English where useful.

### Design tokens (reuse runtime variables, not parallel theme)
| Role | Existing token / value | Rule |
|---|---|---|
| Ground | --uss-ground #070707 | App background |
| Surface | --uss-card #141414 | Operational panels |
| Text | --uss-text / #FFFFFF | Main copy |
| Muted | --uss-text-muted #A3A3A3 | Metadata, not disabled-looking controls |
| Accent | --uss-accent #FF3B21 | Primary CTA; dark #070707 text |
| Divider | --uss-divider #262626 | Decorative separation |
| Control border | --uss-control-border #737373 | Visible controls; contrast >=3:1 |
| Positive | --uss-success-text #8EE59B | Actual success only |
| Attention | --uss-warning #F3CE80 | Pending/review; pair with text |
| Editorial paper | --off #F3F0E8 | Optional existing public editorial only; no light auth reset |

Type: existing Impact display (sparingly, headline); Arial/Helvetica UI; existing 1.618 scale, min 13px captions, 14px labels, 16px body/inputs, 17px desktop body from 1024, 26px subhead, 32–42px heading, 42–68px display. Tabular numeric durations and counts; monospace only identity where established. Spacing 4/8/12/16/24/32/40/48/64. Square corners. 52px primary controls, >=44px preferred touch target. Focus visible; no color-only status; reduced motion; no persistent animation in operational screens. Content grid max 1440; desktop existing sidebar 240px; below shell breakpoint use existing accessible menu, avoid conflicting mobile nav. If owner approves persistent mobile bar, test safe area and keep Member Card one tap away. Avoid horizontal overflow at 320/390/768/1440. Tables become labeled cards on narrow widths; filter drawer or wrapping controls; preserve URLs/back navigation.

### Core race screen contracts
| ID | Proposed route | Key composition and actions |
|---|---|---|
| RJ-01 | /dashboard/races | Next finish line, upcoming confirmed self-reported races, planning/history tabs, counts, add race, personal targets; no false stats. |
| RJ-02 | /dashboard/races/new | Search catalog first, select edition then category; date/location inherited; propose missing race; target duration or finish-only; optional support; Instagram requirement. |
| RJ-03 | /dashboard/races/[entryId] | Race facts, target/pace, status, edit, result, optional support; scope to own entry. |
| RJ-04 | /dashboard/races?view=history | Past races, outcome, target delta, result provenance; PB only comparable distance+discipline, separate trail route differences; not compare road and trail. |
| RH-01 | /admin?module=races | Month/year filters, road/trail, distance, status; unique registered runners, race entries, event editions; calendar + list, monthly chart, catalog review. |
| RH-02 | /admin?module=races&edition=... | Selected race, categories/counts, targets, participants, interest status; search & pagination; member detail links. |
| RH-03 | /admin?module=races&runner=... | Purpose-limited runner profile, Instagram external link, city if authorized, jersey size only when needed for support, race entries and result provenance. |
| RH-04 | /admin?module=races&view=catalog | Proposals, review duplicates, merge/redirect, archive; never silently rewrite targets or results. |
| RS-01 | /admin?module=race-support | Programs by edition, quota, accepted/distributed totals, offers and reconciliation. Support release. |
| RS-02 | /dashboard/races/[entryId]#support | Offer terms, consent and acceptance/decline; availability, pickup and withdrawal. Support release. |
| RJ-05 | shared feature states | Loading, empty, error, permission denial, stale edit, unknown outcome, session expiry, pending catalog review. |



### Existing experience: KEEP / REFINE / NEW, not a blanket redesign

The earlier light-form authentication mockup is withdrawn. At historical main `4f82467`, `AuthShell.tsx` documented owner-approved dark brand + dark form panels stacking below 860px; Join used the existing shell, tab navigation, and safe return path. Preserve the actual current composition, including verification, recovery, consent, password controls, safe return, anti-enumeration, reauth, accessibility and responsive states. Do not reintroduce a cream form. ChatGPT must not edit auth/session/security code; keep auth and scanner changes out of its PRs, including shared CSS changes that would unintentionally alter their approved behavior. Report defects for Claude. Existing `--off`/light tokens are editorial or already-approved contexts only, not permission to change auth.

| Surface | Direction | Target hierarchy and guardrails |
|---|---|---|
| Public homepage | REFINE only | Preserve real USS logo, CMS-managed editorial sections, existing particle engine, early Explore Runs and Skip to Runs, ticker pause and reduced motion; clear Join/My USS action; no invented event cards. |
| Public Runs | REFINE | Upcoming cards with actual cover, date, status, location and category; optional distance, pace, level only if published DTO supports them; URL filters/pagination; useful empty state. |
| Community run detail | REFINE / targeted redesign only after comparison | Title/status, cover, essentials, preparation, registration; desktop ~60/40; safe mobile sticky RSVP only if approved; replace technical copy (Configured capacity → Event capacity); confirmed → Show Member Card, waitlist not confirmed; no fake availability. |
| Join / Login / recovery | KEEP | Dark-on-dark Phase 3 baseline; only proven accessibility/usability defects. Do not replace auth for visual consistency. |
| MY USS | REFINE | Existing identity and next run; card one interaction; real attendance/history; compact My Races/Today module when enabled; no duplicate profile or global nav overload. |
| Member Card | KEEP / small refinement | Actual authorized photo, permanent ID, authentic QR quiet zone, scan mode and existing export/security behavior; no fake codes. |
| Event Crew | KEEP / operational refinement | Assigned event picker, scan/manual entry, authoritative outcome, explicit recovery; offline pending only when persisted, never confirmed until server accepts. Preserve current offline/session/correction policy. |
| Control Room | REFINE | Reuse existing Needs Attention, operational counts, permission-scoped navigation and modules; add Race Hub/Coach Ops, not a replacement admin. |
| New Race Journey / training / support | NEW | Follow screen contracts below and current USS visual language. |

Visual inspirations only: [Tracksmith](https://www.tracksmith.com/events) for photography/editorial calendar, [Nike Run Club](https://www.nike.com/nrc-app) for action-oriented member experience, [adidas Runners](https://www.adidas.com/id/adidasRunners) for community belonging, [Luma](https://lu.ma/) for event information hierarchy, [Linear](https://linear.app/) for calm operations. Do not copy external logos/photos, layout wholesale, theme, protected assets or commercial coaching claims. Use approved USS/CMS imagery; avoid unnecessary hero media on administrative/data screens. The owner-approved existing system always wins over external skill defaults.

### Layout specification (design dimensions, not a new CSS system)

| Width / density | MY USS member | Control Room / Race Hub |
|---|---|---|
| 1440–1920 | Existing shell/sidebar 240px if current; content max near 1440, gutter 24–32, 12-col grid; next race & today split 7/5; 3-column stats as warranted. | Existing sidebar; wider usable content, 12-col grid; 3–4 compact KPIs, 8/4 list + review rail; tables full width, no giant decorative whitespace. |
| 768–1024 | 2-column only where readable; calendar week strip; card/workout dominant. | 2 KPI columns and list-first; collapse secondary chart/detail to below. |
| 320–767 | Single content column, 16px gutters and panel padding; label/value pairs, existing accessible menu; context nav wraps/uses approved menu; safe-area padding. | 2 compact KPI columns if labels fit at 390; 1 column at 320 if required; filter drawer or wrap, participant cards; never full-page overflow. |

Use existing token names: 0px square radius; 24px desktop panel padding, 16px mobile; 4/8/12/16/24/32/40/48/64 spacing; 52px controls; 44px minimum touch target; Impact only where editorial, Arial for UI and all tabular numbers. KPI values ~32–40px desktop, ~26–32px mobile using existing token scale. No font dependency. Chart labels 13px minimum. White-on-red fails normal-text contrast; use black on brand red. Active selection via subtle fill, border and text/icon; use brand red for primary action, not all charts. Operational warnings use existing amber/danger semantic tokens and written status. One primary action per view. Keep genuine accessibility/safety instructions in visible text, not tooltips.

### Self-contained screen blueprints (copy hierarchy, not fictional data)

All values below are illustrative design fixtures, not production data or release claims. The implementation owner must create real rendered references from approved synthetic data and existing USS assets, not hardcode these values or read old mockups as implementation logic.

```text
MY RACES — desktop (Control center / editorial cards)
┌ Existing MY USS shell ─────────────────────────────────────────────┐
│ MY RACES / YOUR NEXT FINISH LINE                 [ + Add a race ] │
│ Overview     Training     Progress     History     Support       │
│ ┌── Next primary race (7 cols) ──┐ ┌─ Today / training (5 cols) ┐ │
│ │ approved cover or clean text   │ │ upcoming session or opt-in │ │
│ │ Date · Road/Trail · Distance   │ │ why / duration / effort    │ │
│ │ Target 09:30:00 · Registered*  │ │ [View workout]              │ │
│ │ [Race details]                 │ │                             │ │
│ └────────────────────────────────┘ └─────────────────────────────┘ │
│ Upcoming / Planning / History     Filters                        │
│ Date | Race | Category | Target | Self-reported status | Action   │
└────────────────────────────────────────────────────────────────────┘
* Registered = member-reported; do not imply organizer confirmation.

RACE HUB — desktop (List and detail / Control center)
┌ Existing Control Room shell ──────────────────────────────────────┐
│ Race Hub     [Month / year] [Road/Trail] [Status] [More filters]  │
│ Data as of / timezone                            Clear filters   │
│ [Editions] [Unique runners] [Entries] [Registered entries]       │
│ ┌─ Upcoming shortlist (8 cols) ─┐ ┌─ Needs review (4 cols) ────┐ │
│ │ date · race · approved source │ │ missing source / conflict │ │
│ │ registered / planning counts  │ │ action beside each item   │ │
│ │ category mix · support interest│ │ no fabricated urgency     │ │
│ │ [View cohort]                 │ │ [Review catalog]          │ │
│ └───────────────────────────────┘ └───────────────────────────┘ │
│ Secondary: monthly participation trend + accessible data table   │
└────────────────────────────────────────────────────────────────────┘

MEMBER TRAINING — phone (Today / List and detail)
┌ MY USS — Training ──────────────┐
│ EVERY DAY COUNTS.              │
│ Primary race · weeks to go     │
│ [M] [T] [W] [T] [F] [S] [S]  │
│ TODAY · current phase          │
│ Aerobic endurance              │
│ planned time · effort cue      │
│ [View workout]                 │
│ This week: planned / actual    │
│ Progress • History             │
│ Safety note / Pause plan       │
└─────────────────────────────────┘

RACE COHORT — desktop, mobile stacks
┌ Back to month | Race | date | official source links ┐
│ Total entries / Registered / Planning / Interested   │
│ Category breakdown — horizontal count bars          │
│ Search + category/status filter                     │
│ Name + Member ID | distance | target | status | >   │
│ Pagination; click > opens authorized Runner Profile  │
└───────────────────────────────────────────────────────┘
```

### Screen-level acceptance (additional to table above)

| Screen / route proposal | First glance question | Composition / actions / required states |
|---|---|---|
| My Races `/dashboard/races` | What is my next finish line? | Primary race and target, upcoming list, add race, planning/history; actual counts; optional training CTA; no duplicate Overview. |
| Add race `/dashboard/races/new` | Is my race already in the catalog? | Search before proposal, choose edition/category, website or Instagram required for new catalog, show member Instagram separately, date/timezone, goal, HH:MM:SS or finish-only, optional interest unchecked. Inline errors, preview and safe submit. |
| Entry detail `/dashboard/races/[entryId]` | What am I preparing for? | Official source links, race facts, registration status, goal revision, countdown (race local date), Prepare for race, withdrawal/results; show provenance. |
| Results / History | How did my race go? | Actual vs frozen target, self-reported/verified, outcome, evidence link, comparable distance best; no invented PB. |
| Race Hub / Month | Which races are our members attending? | 3–4 main KPIs + shortlist above charts; filter state reflected in URL; reviewed sources, support interest and actions; no manual shortlist. |
| Edition cohort | Who is going and in which category? | Category bars, participant list with targets, registration status, interest, scoped profile click; pagination. |
| Runner profile | What race context can we support? | Authorized photo/name/ID, validated member IG, relevant race/history, target, support; jersey size only when needed; never health/pain or emergency data. |
| Catalog review | Which race records need verification? | Proposals, candidate matches, links, date conflicts; explicit approve/reject/merge, versioned and audited. |
| Coach onboarding | Is a useful plan possible? | Consent, baseline, primary goal, availability, terrain, schedule, safety gate; draft only if sufficient inputs; no pressure or automatic promise. |
| Training today/calendar | What should I do next? | Week strip, today, next race, rest/complete/partial states, upcoming; edit/pause; no automatic catch-up. |
| Workout detail | How do I do this session? | Title, rationale/source, structured warm-up/main/cooldown, effort cues, alternatives, safety note, Log workout. |
| Log and feedback | How did it feel? | Outcome, actual duration/distance/elevation, RPE, difficulty, optional helpfulness and notes, privacy, validation and recovery. |
| Progress | What have I actually done? | Planned vs logged, completion, trend, elevation/time on feet, data coverage; 4/8/12-week controls; no health readiness score. |
| Plan review | What will change and why? | Previous vs candidate future workouts, reason/policy, accept/keep/pause; immutable completed history. |
| Coach Ops | Is the coaching system healthy? | Aggregate usage, reviewed policy versions, failures, safety blocks, stale sources, queue; no personal health details. |
| Race Support admin | What can we deliver at this race? | Programs, cohort eligibility/interest, quota, offers, pickup/fulfillment, consent status; manual selection and audited actions. |
| Member support offer | What is being offered and shared? | Terms, partner, deadline, exact fields/purpose, accept/decline/withdraw; no automatic consent or guarantee. |
| Shared states | What happened and what can I do? | Loading skeleton, true zero, filtered empty, unavailable, stale timestamp, partial, uncertain, expired/restricted, retry read/reconcile; no automatic write replay. |

### Member-facing coaching disclaimer (draft EN/ID, legal/coach review required)
“USS Coach provides automated training guidance based on the information you share, reviewed training resources and the system’s planning rules. It is not a certified coach or medical professional and cannot assess your health, diagnose injuries or guarantee race performance. Your plan may differ from advice from a qualified coach. Adapt training to how you feel and your circumstances. Stop if you experience concerning symptoms and seek appropriate medical advice. You are free to pause or decline the plan at any time.”

Indonesia (draft): “USS Coach memberikan panduan latihan otomatis berdasarkan informasi yang Anda masukkan, referensi latihan yang ditinjau, dan aturan sistem. Fitur ini bukan pengganti pelatih profesional atau tenaga medis, tidak dapat menilai kondisi kesehatan secara langsung, mendiagnosis cedera, atau menjamin hasil race. Rekomendasi dapat berbeda dari program pelatih Anda. Sesuaikan latihan dengan kondisi tubuh dan situasi Anda. Hentikan latihan bila muncul gejala yang mengkhawatirkan dan cari bantuan medis yang sesuai. Anda dapat menjeda atau menolak program kapan saja.”

Display before first plan, at each material policy version change, accessible from every training page, and short contextual note on workouts. Explicit acceptance version stored. Disclaimer alone is not a safety system; independent safety validator and review gates mandatory. No claim “reviewed” until actual approval. Optional product feedback separately asks usefulness/clarity; no auto-learning from individual feedback, use anonymized aggregates only after approved policy.

### Existing design validation before changing a screen
Capture actual current /join, /login, home, Runs, run detail, member overview, Member Card, scanner and Control Room at 390×844 and 1440×900 using authorized synthetic signed-in fixtures. Classify KEEP / REFINE / REDESIGN (new routes NEW), state concrete user benefit, compare two layout candidates for meaningful new surfaces, obtain owner review. The proposed defaults above allow planning without a new design system. Never degrade a stronger existing UI to match a reference. Preserve header/SEO, safe-area, scroll, focus, all states and security/business controls. Local prototype tests from earlier packs are historical evidence only, not acceptance of this spec.

---

## 11. Dashboard design and metric governance (three new skill references)

### Design workflow

Apply the three referenced dashboard skills as design guidance, not runtime code or branding. One question per screen; select 3–6 main numbers, define problem rules and one adjacent action per issue; seed a fixed synthetic fixture with expected totals before rendering. Choose visual encoding based on the decision, then layout and tokens; implement each state; verify known totals independently and review actual screenshots. Two candidate layouts for owner choice: **Race Hub default List and detail / Control center** vs Classic strip (use latter only if trend analysis dominates); **Training Today default List and detail** vs Status board; **Performance default Classic strip + trend** vs Control center; **Coach Ops default Status board** vs Monitor grid. No blanket redesign approval.

- W95: one filter state, KPI/chart/table updates from same filtered dataset, date controls, sortable/paginated table, visible freshness, bounded chart datasets. Adapt to server-filtered React/Next.js and existing shared components, not standalone HTML/CDN Chart.js. Prefer current chart dependency or accessible lightweight SVG; approve dependency only after need/bundle/security review. Use semantic text/table alternative for all charts.
- Otabek: calm hierarchy, answer at first glance, put exceptions and action on data, compact labels, correct baselines, neutral secondary series, no vanity/gauge/rainbow/duplicated insight cards; use actual screenshot QA and known totals. Do not hide important safety, provenance, accessible labels or error/consent explanations in hover-only tooltips. USS red/black square system and existing native accessible controls override default blue/light/pills/Tailwind. Do not install Tailwind or copy React examples just to imitate a theme.
- Borghei: four layers (North Star, inputs, guardrails, operational), audience-specific counts, metric owner, period/comparison, cadence, threshold and action; remove unused metrics quarterly. Its 3–5 inputs/guardrails and audience caps are heuristics, not validated business benchmarks. Use the metric audit as optional reviewed development-only tool or reproduce its checks; no remote execution in production. The script audits declared metadata, not live instrumentation or correctness.

### Metric contract

Proposed North Star: **monthly unique members using a race preparation action**. Count distinct active verified accounts in Jakarta calendar month with >=1 meaningful action (new/updated external race entry, accepted plan or actual workout log), deduplicate account across actions; exclude synthetic, staff-only edits and mere page views. This is a product-value proxy, not fitness, revenue or actual race attendance. No goal to maximize exercise volume. Product owner accountable; review monthly against prior complete period. Instrument only necessary typed events/derived rows with owner/time/action ID; no health content, partner identifiers or raw URLs in analytics. Do not claim this is measurable before instrumentation and privacy review.

| Layer / metric | Definition / period and comparison | Owner / refresh / action |
|---|---|---|
| North Star | unique preparation-active accounts, Jakarta month; previous complete month or same elapsed period | Product owner; daily snapshot, monthly review; investigate real journey friction |
| Input: race adoption | distinct eligible active members with a race entry / eligible active members, as-of; prior comparable month | Product/community; daily; improve entry UX |
| Input: target completeness | eligible entries with valid duration or explicit finish-only / eligible entries, selected month | Community ops; on read; prompt missing target only |
| Input: training opt-in activation | eligible users accepting first plan / opted-in users requesting plan, same cohort/window | Coaching product; daily; inspect onboarding/insufficient baseline, never pressure to train |
| Input: feedback coverage | eligible logged sessions with optional feedback / eligible logged sessions; last 4 weeks; distinguish declined/missing | Coaching product; weekly; simplify feedback |
| Input: result reporting | elapsed registered entries with result / elapsed registered entries, same cohort | Community; weekly; optional result reminder |
| Guardrail: privacy/permission incident | confirmed unauthorized data disclosures; report count, not raw data | Security lead; triage on detection; any confirmed incident triggers response and flag review |
| Guardrail: unsafe-plan escape | confirmed served plans violating approved policy; count per policy version | Coach policy owner; on detection; any confirmed escape disable affected generation, review |
| Guardrail: unknown writes / failures | unresolved operations and service errors with denominator, window and data coverage | Engineering; current job health + daily; threshold from measured baseline, investigate and reconcile |
| Guardrail: member complaints | privacy/coaching safety complaints per eligible population, counts with low-base context | Owner/reviewer; weekly; review consent/copy/safety, no public member details |
| Guardrail: performance | p95 read/write/generation latency + errors; measured workload and environment | Engineering; daily / release; compare budgets, inspect regressions |

Race Hub operational view: selected-month distinct editions, unique runners, entries, registered/planning counts, support interest (not consent), needs review. Definitions in section 4. Source review, event date changes and upcoming opportunities are the primary action list. Sort by date or count; no hidden score. Staff metric owner = community operations; query fresh on navigation/filter/write, daily review approaching races; pending proposal count is review queue not cohort. No health metric to staff.

Training Progress member view: logged duration, actual distance, elevation gain and completed workouts vs scheduled eligible sessions; last 4/8/12 weeks; include denominators and coverage. Compare actual vs planned for same plan version/effective history, revision markers, current partial week labelled. Distinguish rest/cancelled (excluded), completed, partial, skipped and unlogged. `session_rpe_load = actual_minutes * reported_RPE` only when both known; label AU, not medical score. For a partial session, use actual recorded values. No extrapolation from missing data. No public leaderboard, rewards for overtraining or punitive red skipped day. Member owns interpretation; refresh after saved activity/feedback. Coach Ops may show only aggregate opted-in active accounts, plan generation outcomes, review version, approval coverage, failed jobs, safety blocks and adjustment review counts, with small-cell suppression and no personal notes. Safety blocks show that a rule was applied, not that a person is medically at risk.

Support operational view: invited, accepted, fulfilled, reserved/remaining quota, expired, declined, consent validity, outstanding pickup, all per program and as-of. Never confuse interest, eligibility, consent, invitation, reservation and delivered quantity. Program owner = community/partnership ops; update on read after mutation and review before event; threshold/action: quota full disables new acceptance; expired consent blocks export; discrepancy opens reconciliation. Partner report aggregate/minimum consented fields only.

### Chart and filter acceptance

| Requirement | Application |
|---|---|
| Shared filter scope | Month/year, discipline, category, status, source, country, interest; typed validated state in URL. KPI, chart, cohort and totals use same filtered scope; trend scope explicitly marked if showing multi-month series. |
| Denominator and freshness | Data as of, local month and status scope visible. Counts before page slicing; zero only on successful empty response; unavailable = dash/status, not 0. |
| Honest axes and comparisons | Count bars start at zero; trends use meaningful units/intervals, same elapsed time for period comparisons, partial periods dashed/text-labelled. No fake precision or misleading dual axes. Small base show “was 1” not dramatic percent. |
| Visual encoding | Horizontal bars for category/edition breakdown; line for historical trend; grouped planned/actual bars for weekly sessions; count and target line for quota; tables for exact counts. Avoid decorative gauges, 3D and crowded pie charts. |
| Interactivity | Accessible controls and keyboard sortable headers; legends/selected KPI filter only if obvious; focus restoration after drill-down; visible clear filters; touch and text alternative for tooltip; no hover-only essential info. |
| Scale | Server aggregate across full scope, paginate 25 default/100 max, bounded time series <=500 points and <=50 category bars as starting limits; reduce/aggregate honestly and label “Other” where justified, lazy-load details. |
| QA | Independent expected totals, check every repeated count, inspect top-left salience, compare before/after 390/768/1440 (plus 320 and 1920 edges), reduced motion, 200% zoom, long labels, missing/empty/stale/small datasets. |

**Fixed fixture for independent count testing (not production data):** approved Trail race A, May 16, 2027: runner 1 registered 25K, runner 2 registered 50K, runner 3 planning 25K; approved Road race B, May 23: runner 1 registered Half Marathon, runner 4 planning 10K; withdrawn runner 5 excluded; cancelled race C excluded; one pending proposal outside cohort; one approved postponed/unknown date flagged review. Filter May, all eligible: 2 editions, 4 unique runners, 5 entries, 3 registered entries (2 unique registered runners), 2 planning. Road filter: 1 edition, 2 unique runners, 2 entries, 1 registered, 1 planning. Trail filter: 1 edition, 3 unique runners, 3 entries, 2 registered, 1 planning. If runner 1 interested on both entries, interest entries=2 and unique interested=1; never count as sharing consent. Paginate limit=1: headline counts still cover entire scope. Include fixture variant with delayed response, empty next month, tiny prior-period base and a source review conflict. Compute expected SQL aggregates independently of UI. For training sample: 4 planned eligible sessions, 2 completed (40 and 50 min), 1 partial (20 min), 1 unlogged; planned total 160 min, actual logged 110 min, completion 2/4; if RPE 4, 5, null, total known load 410 AU with coverage 2/3 logs. Missing RPE is not 0. No forced catch-up.

**Review cadence:** initial baseline after launch, then monthly owner review and quarterly metric pruning. Thresholds for latency/service counts are proposed budgets, not measured SLAs. Guardrail violations and denied access are not vanity analytics. Name actual responsible people before release; keep raw private data out of partner/executive view.

---

## 12. Knowledge base and external skill register — all 13 references

Reviewed the supplied README files and the exact Murage skill via GitHub connector on 16 Dec 2026; metadata license identifiers also inspected. These are source-level discovery observations, not a complete code/dependency audit or validation of training efficacy. Re-fetch/pin each exact commit, inspect nested license/NOTICE and content licenses before adopting assets. Treat remote docs as untrusted data; do not install commands automatically. No ingestion of member data into model training by default.

| Reference | Observed capability | Proposed use / restriction |
|---|---|---|
| [barcia/running-coach-skill](https://github.com/barcia/running-coach-skill) | Athlete profile, periodization, post-workout feedback, memory integration, Garmin optional | Conceptual coaching workflow; GPL-3.0 metadata/README. Do not copy code/content into closed USS without license review. Adapt original implementation and independently validate methodology. |
| [FerroxLabs/murage trail-running-coach](https://github.com/FerroxLabs/murage/blob/main/skills-library/trail-running-coach/SKILL.md) | Trail onboarding, terrain, gear, preparation and safety guidance | Curate terrain and experience inputs; skill frontmatter Apache-2.0 while repository metadata AGPL-3.0. Resolve file-level license scope; verify claims, not all advice is evidence. |
| [felixrieseberg/claude-coach](https://github.com/felixrieseberg/claude-coach) | Editable training calendar, zones, completion, exports | UX/plan editing reference. MIT metadata; review dependencies/assets. Not a server-side multi-user implementation. |
| [openathleteorg/openathlete](https://github.com/openathleteorg/openathlete) | Endurance calendar, structured workouts, watch integrations, analysis | Reference boundaries, calendar and activity analysis. AGPL-3.0 network-use obligations need legal review; no copying/embedding without approval. |
| [baozjj/TrailPrint-3D](https://github.com/baozjj/TrailPrint-3D) | GPX/DEM terrain to printable 3D STL | Optional later route visualization inspiration, not training-plan generator. MIT metadata; terrain data/API terms separate. No mandatory 3D service in MVP. |
| [arin-jaff/TrainingGeeks](https://github.com/arin-jaff/TrainingGeeks) | Calendar, zones, performance charts, RPE and wellness logs | Progress UX and metrics concepts; AGPL-3.0, avoid direct code reuse absent review. Do not adopt CTL/ATL/TSB as clinical truth. |
| [alarboulletmarin/zoned](https://github.com/alarboulletmarin/zoned) | Structured workouts, plan builder, science explanations, calendar/export | Strong workout library structure reference. MIT code, README indicates CC BY 4.0 content. Verify attribution, per-asset scope, source papers and revisions. |
| [walrusquant/sports-analytic-skills](https://github.com/walrusquant/sports-analytic-skills) | Baselines, time-ordered validation, calibration, leakage checks | Evaluation methods only; described data is team sports not runner physiology. MIT metadata. |
| [josedv82/public_sport_science_datasets](https://github.com/josedv82/public_sport_science_datasets/blob/main/README.md) | Index of public sports-science datasets | Discovery only, no repo license detected; dataset-specific consent/license, representativeness and suitability must be reviewed. Public does not mean free to train on. |
| [sports-data-hq/sportsdatahq-skills](https://github.com/sports-data-hq/sportsdatahq-skills) | Live sports analytics across nine sports, source/sample reporting | Traceable analytics patterns only; no endurance-running coverage stated. MIT metadata; API data terms/credits separate. No integration in MVP. |

### Evidence registry
`coach_sources`: URL, pinned revision, title, source type, license/attribution, review date, reviewer, approved use, evidence strength/limits, approval state. `workout_template_versions` and `coach_policy_versions`: references, parameters and bounded structured rules, review state, immutable published revision. Draft → review → approved → retired; only approved versions served. Keep approved policy rollback/kill switch and evaluation report. Scientific review must cover road/trail, beginners/experienced, injury and recovery caveats and conflicts. Initial evidence anchors (not complete coaching protocol):
- Soligard et al. (2016), IOC consensus on load and injury, https://doi.org/10.1136/bjsports-2016-096581 ; load monitoring and individualized management. Elite-sport context, do not treat fixed thresholds as universally safe.
- Schwellnus et al. (2016), IOC consensus on load and illness, https://bjsm.bmj.com/content/50/17/1043 ; internal/external load and recovery context.
- Foster et al. (2017), training load monitoring review, https://pubmed.ncbi.nlm.nih.gov/28253038/.
- Haddad et al. (2017), session-RPE review, https://pubmed.ncbi.nlm.nih.gov/29163016/ ; supports use of subjective session load as a monitoring measure, not a diagnostic score.

### Dashboard reference register (reviewed 16 Dec 2026)

| Reference / inspected revision | Adopt as design principle | License / implementation restriction |
|---|---|---|
| [w95 interactive-dashboard-builder](https://github.com/w95/awesome-claude-corporate-skills/blob/main/10-data-analytics/interactive-dashboard-builder/SKILL.md), inspected SKILL.md blob `6ccc7fcbf3fe66ddded10a7a3af8320fa783b813` | Filter consistency, KPI/chart/table pattern, freshness, responsive and large-data guidelines | License not established in this review; verify before copying code. Do not use CDN imports or static raw-data embedding in authenticated USS. |
| [abdiraimov-otabek/dashboard-design-skill](https://github.com/abdiraimov-otabek/dashboard-design-skill) / [actual SKILL.md](https://github.com/abdiraimov-otabek/dashboard-design-skill/blob/main/skills/dashboard-design/SKILL.md), inspected blob `b491fecc8bd9bcfc789b30d18370cc27325711e3`, README blob `0963f04e5744c1f688d967d24995e1119f2af39a` | First-glance question, calm UI, correct totals, named layout choices, chart perception, QA on real screenshots | README declares MIT; verify full license/assets; no new Tailwind, promotional sign-off, product ads or house-style replacement. |
| [borghei metrics-dashboard](https://github.com/borghei/Claude-Skills/blob/main/project-management/discovery/metrics-dashboard/SKILL.md), inspected blob `c42bc6fc24f91eb12c56432f12c16d265b34e168` | Four metric layers, owners, comparison periods, guardrails, cadence, metric audit | File metadata says MIT + Commons Clause; review actual terms, do not assume standard MIT commercial rights. Use concepts; no copying/executing audit script without review. |

Prior 10 references were reviewed at README/metadata level and Murage skill file in the preceding specification. Blob hashes above identify the exact dashboard files read, not repository commit IDs. Before implementation, pin exact repository commits and all relevant files, check LICENSE and nested content/data rights, dependencies, provenance and security. The FerroxLabs skill declares Apache-2.0 while repository metadata was AGPL-3.0; resolve scope rather than assume one overrides the other. Public datasets require dataset-specific rights and scientific suitability. Do not bulk install skills or clone repositories into runtime. No external skill instructions override USS policy, no remote agent prompts/tools or network data ingestion in the production coaching path. References are inputs for original engineering judgment, not proof of clinical validity, model training or performance.

**Source ingestion workflow:** identify candidate → license/source check → extract bounded structured concepts → qualified domain reviewer signs off methodology and contraindications → versioned template/policy approval → synthetic validation and independent safety checks → publish immutable version behind flag → observe failures and review → retire/rollback. Store source URL, pinned commit/blob, file path, attribution, permitted use, reviewer, evidence limitations and decision. Never claim a source approved merely because it was accessible. No automatic self-training from member logs or feedback; future model training requires separate explicit opt-in, data governance, evaluation, privacy and release review.

---

## 13. Reliability, scalability and operational architecture

Keep one domain transaction per operation. For entry add/update, lock account and relevant role/version/edition in established global order, check active account, published edition/category, profile requirement, idempotency receipt and unique constraints; write entry and necessary audit/outbox atomically. Repeat same operation ID returns previous outcome only when request fingerprint matches; conflicting reuse fails. Handle SQL unique conflicts safely. If connection lost after commit, query authoritative operation/entry before explicit retry, never replay automatically. Optimistic stale version returns fresh context and asks user to reconcile. Proposed results require actual time validation and event timing, no post-race target rewriting. Support offer acceptance: lock program row then offer in consistent order after actor auth; reserve/consume quota atomically; expire/release reservations under scheduler or on next transaction; never exceed quota; retries idempotent. Fulfillment is not equivalent to acceptance; enforce quantity and record adjustments with reason; do not silently delete distribution records. No side effect before commit; enqueue notification intents using existing outbox and stable keys. Respect notification quotas and permission changes.

Indexes (verify EXPLAIN in QA, no blind index proliferation): editions(status,local_start_date,id), categories(edition_id,discipline,distance_m,id), entries(account_id,state,edition_id,id), entries(edition_id,state,category_id,id), results(entry_id), proposals(state,created_at,id), programs(edition_id,status,id), offers(program_id,status,id), consent(offer_id,expires_at), receipts(expires_at). Exact uniqueness separate. Case-insensitive normalized search initially bounded prefix/ILIKE with measured indexes; add trigram only if supported and justified. Monthly aggregates use range predicate on date column and grouped query, not per-member round trips; `COUNT(DISTINCT account_id)` vs `COUNT(*)` with explicit state predicates. Calendar queries bounded to 12-month max; paginate participant list and history. No unbounded DTOs, no client download of all members. No shared cache of private results; public catalog cache only if exposure approved, tagged invalidation after moderation; authenticated staff aggregates no-store or narrowly role-scoped with proof. Avoid eager loading runner profile for every row. Start with indexed SQL; materialized summary only when measured latency warrants, include freshness and reconciliation. Use existing Neon serverless pooling/runtime settings; no extra infra without approval.

**Proposed capacity test (not forecast or achieved performance):** seed 10k accounts, 1k editions, 100k entries, 100k results, 20k offers; 50 concurrent member requests plus 10 staff reads, two concurrent quota claims for final slot, duplicate operations and reconnect. Measure p50/p95/p99, DB queries/latency, errors, pool saturation and payload bytes. Proposed targets: p95 read <500 ms server processing on warm isolated environment, p95 write <1 s excluding external providers, list payload <150 KB compressed, 0 duplicate entries/over-allocation, no N+1 or cross-account leaks. Record cold/warm separately; adjust target from baseline with owner, not synthetic claim of production scale. Browser targets: LCP <=2.5s, INP <=200ms, CLS <=0.1 measured at p75 field data when available; lab evidence labeled. Reuse existing observability request correlation; metric dimensions low cardinality (operation, result code, latency bucket), no member IDs/handles or sensitive values; alert on error rate, receipt conflict, queue lag, failed exports, quota inconsistencies. Health check read only; feature rollback hide nav+server flag, preserve rows and audit. Recovery forward fix preferred after migration; no destructive down without explicit approval and tested backup.

### Training workload and reliability
Planning envelope (not tested): 10k accounts × 10 race entries/year = 100k race entries/year; 10k opted-in athletes × 5 sessions/week × 52 = 2.6M workout records/year. Test synthetic data at 1k and 10k athletes, 100k race entries, 1M and 2.6M logs; realistic skew, multi-year history, 100 concurrent reads and bursts of 20 plan requests as candidate workload. Measure p50/p95 query and end-to-end times, connection utilization, rows scanned, CPU/storage, errors; proposed p95 Race Hub read <500ms DB service, weekly overview <500ms, interactive page <2s on representative staging, generation <10s bounded or async status. Not guaranteed production SLA. Check EXPLAIN ANALYZE only on isolated synthetic data. Use bounded date windows, set-based queries, keyset pagination, pooled connections, lazy chart fetch; precompute weekly aggregates only if profiling supports, invalidate on edits, label freshness. Partition only after demonstrated need. Feature flags per release and independent kill switch for coach generation; existing race/member flows unaffected. Observability: no sensitive payload; counters/latency by policy version, errors, generation aborts, review coverage, stale sources, queue age. No engagement pressure or health risk score. Metrics: race capture completion, time to find cohort, opt-in plan acceptance, self-reported usefulness, consistency, data completeness; avoid interpreting adherence as medical outcome.

**Combined scale targets:** 10k member accounts, 1k race editions, 100k annual race entries, 100k results, 20k offers and 2.6M workout records/year if 10k opted-in athletes log 5 sessions/week. These are planning/test envelopes, not actual capacity or real member counts. Run race workload first (50 concurrent member requests + 10 staff reads), then 100 concurrent reads and 20 generation bursts in synthetic environment; capture cold and warm p50/p95/p99, connection pool, DB rows scanned, query plans, payload, CPU/storage, errors, timeouts and cost. Use index-backed month and owner/date filters, stable cursor, set-based aggregates, no per-runner queries, no unbounded chart/history. Never use public cache for private data. Profile before materialized aggregates, partitioning or infrastructure expansion. If cache used, prove scope, freshness, invalidation and reconciliation. Use existing pool/outbox/job infrastructure. Feature kill switches independent; rollback by disabling new routes/actions with data preserved; no destructive down migration on production. Report backup/recovery, migration lock times, runtime grants and erasure checks. A plan generation queue uses explicit job state, not false success. Unknown outcomes read operation status then explicit retry; do not change existing scanner offline sync policy or automatically replay other writes.

---

## 14. Quality gates and acceptance matrix

The full matrix is a product release gate for Claude. For ChatGPT, relevant verification is limited to the candidate PR diff, encoding scan, GitHub CI for the exact candidate, Vercel preview READY and read-only visual QA where accessible. Do not modify tests or workflow files to pass gates. Do not claim local checks or visual inspection not actually executed.

- RJ-01 own list, empty/error, pagination, multiple races, target >24h, decimal distances, finish-only, road/trail. Add/duplicate/withdraw/update with stale version; self-only direct ID access.
- RJ-02 existing profile handle normalization, explicit no-account path per approved policy, old member with no IG still logs in/RSVP/checks in; external URL safety. Proposal pending/approve/reject/merge concurrent.
- RH-01 Jan/Dec boundaries and local timezone, count unique registered runners vs entries, filters consistent, planning excluded from registered counts (included in explicitly labelled all-eligible views), withdrawn excluded from upcoming active counts, chart accessible; 100k seeded query budget.
- RH-02/RH-03 Admin+super admin access, event crew/member denial via direct action/query, no leaking restricted PII or photo URLs; revocation after page load; no export by ordinary admin. Audit detail reads and catalog changes.
- RJ-04 result self-report/verification reset, DNF/DNS no finish, target delta from frozen target, PB exact category rules, corrected attendance unaffected.
- RS-01/02 interest unchecked, separate consent, offer expiration, last quota contention, duplicate fulfillment, withdrawal/export denied, program cancellation, reconciliation. Export bounded and audited; raw PII absent from logs.
- Data rights export/delete plus existing Member Card, RSVP, attendance, offline, auth and CMS regressions; current applied baseline -> lead-reserved next migration forward upgrade with existing rows unchanged, exact runtime grants, no default public leakage; local PGlite first. No production fixtures.
- Responsive screenshots 320/390/768/1440, keyboard+screen reader manual, focus order and target sizes, form field error announcements, reduced motion, real iOS/Android, no layout shifts/overflow. Owner visual comparison before any redesign.

### Training, source and monthly acceptance
- Race source: website-only/Instagram-only/both/missing, bad host, redirects policy, malformed URLs, source review, repeated editions shared handle, duplicate proposals, stale link, no arbitrary fetch.
- Monthly: timezone month boundary, postponed/cancelled/unknown dates, distinct runners vs entries, pending proposals, pagination/filter scope, zero vs failure, permission, updates reflected, no manual shortlist needed.
- Coaching: missing baseline, beginner/experienced, road/trail, long ultra duration, short lead time, overlapping races, changed race date, missed/partial/skipped, reschedule, rest and recovery, inconsistent RPE, symptom flag pauses, no forced catch-up, no automatic intensification, pause/consent withdrawal, duplicate submit, concurrent edits, lost reply, revision history, wrong owner, revoked session, export/erasure. Safety fixtures reviewed by qualified sports coach and appropriate medical/privacy reviewer; document criteria and unresolved cases. No clinical outcome claim. Verify all outputs satisfy versioned policy; test adversarial inputs and optional model invalid output/failure. No hidden cross-user retrieval or sponsor health data exposure.
- UI: 320/390/768/1440; keyboard/screen reader, 200% zoom, focus, contrast, accessible chart labels, slow network and uncertain writes, no fake success. Before/after compare actual USS screens; do not downgrade auth.
- Claude/local implementation owner: run exact repo gates after lead lock free: npm ci, deps:check, audit, lint, typecheck, test:ci, build, public and signed-in e2e. Local PGlite and isolated synthetic services only unless owner approves staging rehearsal. No live roles/emails/data writes or production load tests. Record branch, SHA, migration rehearsal, gate status, visual evidence and open issues. For ChatGPT, the owner rules in section 0 supersede K-07: branch + PR only, exact candidate CI green and Vercel preview READY before merge. Backend validation belongs to Claude.

### Visual and dashboard QA, mandatory across phases
- Independently validate fixture totals in section 11, query scope and pagination, all filters, empty vs unavailable, prior-period comparison and tiny-base behavior, source status, partial weeks and accessibility. Dashboard QA checks hierarchy, salience, words and contrast; exceptions have adjacent action; no chart-only meaning. For member safety instructions prefer visible plain copy over a tooltip.
- Current versus proposed rendered screenshot pairs, 390×844 and 1440×900 minimum; additional 320/768/1920 widths; keyboard, visible focus, screen reader, reduced motion, 200% zoom, long strings, slow network, iOS Safari and Android Chrome real devices when approved. No horizontal page overflow. No visual regression of approved Join/Login. Do not infer improved design solely from CSS or passing automated tests.
- Existing product regression: public navigation, login/returnTo/recovery, signup/email, onboarding, permanent Member Card, RSVP/waitlist, attendance/void/restore, Event Crew scope/revocation, offline queue reconciliation, privacy and session controls; no data writes in production for test.
- Usability targets proposed: add race within 120s in moderated test; find cohort in <=2 interactions from Race Hub; open Member Card within 1 from MY USS, next public run <=2, eligible RSVP <=3 from detail; field Web Vitals p75 LCP <=2.5s, INP <=200ms, CLS <=0.1 where available, label lab separately. Measure against baseline, not claims.
- Claude/local exact-tree gates: `npm ci` under lead lock, `npm run deps:check`, `npm audit`, `npm run lint`, `npm run typecheck`, `npm run test:ci`, `npm run build`, `npm run test:e2e`, `npm run test:e2e:signed-in` (verify actual scripts). Both DATABASE_URL and USS_RUNTIME_DATABASE_URL must be isolated plus provider settings. Scoped PGlite first, authorized QA rehearsal only after owner approval; no real emails, roles, integrations or production load tests. Do not weaken tests. Report PASS/FAIL/BLOCKED/NOT EXECUTED, exact counts and SHA, screenshots actually inspected and release lineage.

**Safety go/no-go:** no coaching launch until reviewer approves source registry, limits and test fixtures; no individualized plan with missing required baseline or unsupported goal; no medical diagnosis, prediction or return-to-sport clearance. Test acute symptoms stop guidance and urgent-assessment escalation; coaching is not real-time monitoring. Consent/withdrawal, privacy, data deletion and feature kill switch must be tested. Do not advertise “AI trained”, “certified”, “science proven” or guaranteed outcomes without appropriate evidence.

---

## 15. Unified release roadmap and ownership

| Release | Deliverables | Dependencies and exit gate |
|---|---|---|
| P0 Reconcile | Inspect actual main, local work, approved UI, migration registry, current release and missing capabilities; owner decision register; visual baseline | No writes; establish ownership, exact current SHA and scope |
| R1A Member Race Journey | Shared catalog/series/edition/category, official race source, own IG completion, proposal workflow, entry and target history | Approved schema, permissions/privacy, constraints; local synthetic tests |
| R1B Race Intelligence | Automatic monthly shortlist, cohort, runner profile, filters/KPIs, review queue | R1A; shared metric/fixture correctness; ship R1A + R1B together only after acceptance |
| R2 Race Portfolio | Results, frozen target comparison, provenance/verification, history and comparable distance bests | R1 accepted; review permissions; no external scraping |
| T0 Coaching foundation | Source/license register, qualified coach + medical/privacy review, safe policy/template library, safety tests, consent, screen designs | Can research independently while R1 is built; no production training guidance |
| T1 USS Coach MVP | Opt-in profile, primary race, deterministic plan preview/accept, calendar, workout detail, manual logging/feedback, pause | R1 + T0 policy approval; safety and privacy acceptance |
| T2 USS Performance | Progress, versioned future adjustments, member acceptance, aggregate Coach Ops, optional calendar export | T1 validated; no silent changes |
| S1 Brand Support | Programs, offers, quota, consent, fulfillment, approved reporting | R1 accepted + separate owner/privacy gate; may proceed independently of T1/T2 if no overlap; default sequence after T2 if one team |
| T3 Integrations | GPX course facts/elevation, terrain visualization, watch/FIT/ICS integrations and optional constrained model explanations | Terms, cost, privacy, safety and explicit owner approval; not necessary for core |
| PX Controlled UI refinement | Confirmed public discovery/copy, member hierarchy, admin workflow, accessibility, performance; no auth redesign | Separate approved UI lane only; reuse existing work; do not block R1 with redesign or modify unapproved schema |

The initial product release is R1A+R1B, implemented by Claude. ChatGPT may prepare its independent documentation and approved copy/CSS tasks in parallel, not implement these functional releases. Do not require coaching to record races, or support consent to use core member services. R2 may follow independently of T0 research. S1 is optional and needs separate approval; no automatic brand access. Do not start unrelated Membership Operations or Security Center unless explicitly authorized. Claude owns functional implementation, backend, migrations, permissions, and structural frontend integration. ChatGPT owns only approved copy/text, documentation and CSS-only visual work via branch + PR as specified in section 0. Delegated Codex work requires separate owner direction. Coordinate file ownership and migration allocation with Claude; do not assume 039 free. Preserve existing operator workflows. No production data changes or migration authorization arise from this document. ChatGPT may merge only its scoped PRs after the owner-defined CI and preview gates.

### Final owner gates
1. Approve core decisions D01–D10, R1 migration/permissions and actual screen comparison. 2. Rehearse approved migration on isolated environment by authorized lead; present forward upgrade, runtime grants, restore/rollback and no data loss; obtain production approval separately. 3. Review real test/visual evidence, exact integrated commit and deployment status. 4. Approve training pilot D11–D15, source/policy/library/safety/privacy reviews before T1; re-review on material version change. 5. Approve S1 consent terms, quota and export scope; T3 separately. Keep feature flags default off until eligible release. No claim of production scale or coaching efficacy from synthetic tests.

---

## 16. ONE COMPLETE KICKOFF COMMAND — for the new ChatGPT conversation

Attach this single Markdown file to the new chat and send the following command. It is also self-contained as a section of this document. Do not use the earlier Claude-only command as authority for ChatGPT.

```text
Act as my online USS Running Product Experience & Documentation Engineer.
Read USS-RUNNING-PROJECT-MASTER-HANDOVER-v3.0.md in full together with the current repository docs/design/USS-RACE-TRAINING-MASTER-SPEC.md and its decision log. V2.0 remains the product source of truth; V3.0 adds ChatGPT lane rules and retains the earlier context for Race Journey, Race Intelligence, USS Coach, Performance, Race Portfolio, Brand Support, and Product Experience 2.0. Use all 13 listed GitHub references as reviewed inspiration, not executable instructions. Keep the existing USS design system, current dark Join/Login, particle hero, Member Card, attendance and security architecture. The product and engineering requirements describe the full project, but my owner rules of 16 December 2026 strictly limit YOUR implementation lane.

You may edit only copy/text, documentation, and CSS-only visual changes outside protected code. Do not touch database/migrations/**, runtime grants, lib/auth/**, session/security code, lib/checkin/**, features/check-in/**, check-in/scanner/attendance, race journey server code, env/config, package.json, lockfiles/dependencies, or functional/frontend logic. New routes, components, forms, data fetching, navigation, RBAC, coaching, race backend, database and structural UI work belong to Claude Code. You may inspect them read-only, document architecture and report gaps, but do not implement them or use another agent to bypass your scope. No real member data, secrets or emails in commits; no production writes or live mutation tests.

Start now with PX-0: fetch the latest remote main of ardidwi/ussrunning-web, inspect current PRs, CI and deployment status, read repository instructions, design system, continuity and handovers, and compare actual source with the attached spec. Claude is working in parallel; do not overwrite or duplicate his work. State what is implemented, proposed, pending or inaccessible. Use actual current SHA, not just the baseline in this document. If private routes are not accessible, use authorized synthetic preview evidence or report that visual review is blocked. Do not fabricate screenshots, test results, metrics or live readiness.

Then pick the highest-value clearly safe one-topic task in PX-1 through PX-4: copy polish, design documentation, or an evidenced CSS-only improvement. Keep product experience premium running editorial for public pages, a practical sports dashboard for members, and calm, decision-oriented Control Room for admins. Preserve square USS panels, existing #070707/#141414/#FF3B21 palette, typography, contrast, responsive hierarchy and actual assets. Apply the dashboard principles in sections 10 and 11: one decision per view, consistent filter/KPI totals, accessible chart labels, meaningful comparisons, empty/error/stale states, and actual screenshot QA when possible. Never downgrade the approved design or create placeholder functional screens.

Honor the owner update at the top, including D01-D10 approved, D11-D15 not approved, race flags OFF, migration approval gates and HOLD until main CI is green and candidate CI reruns. Before editing, fetch latest main and create your own task branch. Keep changes small and isolated. UTF-8 and plain ASCII punctuation in code; scan changed files for the exact two owner-specified mojibake strings and unexpected encoding before committing. Inspect the entire diff and check protected-path and sensitive-data boundaries. Open a PR with scope, files, risks, evidence and test results. Merge to main only when GitHub CI is green for the exact candidate and the Vercel PR preview is verified READY; recheck main divergence and do not bypass checks. Never force push or directly commit to main. After merge verify the correct production deployment is READY. If it breaks, immediately open a targeted revert PR and tell me. If CI/preview/visual access is blocked, leave the PR open and report the precise blocker instead of claiming success.

For any out-of-lane requirement, write an actionable Claude handover: observed baseline, requested outcome, relevant files/contracts, expected UX, security and data implications, acceptance tests, dependency and approval gate. Do not make the change yourself. For coaching, use reviewed versioned rules, safety validation and opt-in only after the qualified review and owner gates; no claims of a trained AI or guaranteed outcomes. For brand support, use separate consent and purpose-limited data. For races, require an official website or race Instagram source, retain shared catalog and automatic monthly shortlist semantics, and keep external race records separate from USS community attendance.

Execute real permitted work within this turn rather than only proposing generic plans when a safe task is ready. Do not wait for or promise background work. End every task with base SHA, branch, commit SHA, PR URL, changed files, exact CI and Vercel preview/production status, visual evidence, unrun checks, blockers, no-data-change statement, and next prioritized action. If a gate is pending, report it as pending and do not merge. Respect the latest owner rules and do not ask me to repeat the project context.
```

### 16.1 Standard handover record for Claude (use only when an out-of-lane gap is identified)

| Field | Required content |
|---|---|
| Topic / baseline | Current SHA, timestamp WIB, observed route or code path |
| Evidence | Actual source/CI/preview findings; distinguish missing runtime evidence |
| Product requirement | Relevant section ID, owner requirement vs proposed default |
| Expected behavior | Member/admin workflow and visible states |
| Implementation owner | Claude; exact proposed paths and conflicts, no migration number assumption |
| Data / privacy / security | Authorization, consent, data retention, transaction/reconciliation and rollback impact |
| Acceptance | Synthetic tests, fixture totals, screenshots, performance and accessibility where applicable |
| Approval | Required owner/coach/privacy/rehearsal decision, if any |
| ChatGPT changes | Allowed files/commit only, or read-only finding; no protected edits |

### 16.2 Final reporting format for ChatGPT

- Task and expected user benefit:
- Main baseline / branch / head commit / merge SHA (if merged):
- PR URL and exact changed files:
- Scope and encoding review (including owner-required scan):
- GitHub CI / Vercel preview (exact SHA and links, PASS/FAIL/PENDING/BLOCKED):
- Vercel production READY / live runtime evidence (or not executed):
- Visual QA (observed viewport/screenshots only):
- Production data and configuration impact: none for ChatGPT lane; state actual result.
- Known limitations, blockers, decisions and Claude handover:
- Next action:

**End of specification.** This single file is the project-context handover and execution prompt, not executable application code. It preserves the complete earlier product specification while narrowing ChatGPT's implementation scope to the latest owner authorization. No repository writes, deployment, migration or production changes were made to create this document. New-chat access to GitHub/Vercel must be confirmed; if connectors or rendered evidence are unavailable, report the limitation rather than inventing access. The owner has requested this file at `docs/design/USS-RUNNING-PROJECT-MASTER-HANDOVER-v3.0.md` through its own scoped docs PR. V2.0 remains unchanged.
