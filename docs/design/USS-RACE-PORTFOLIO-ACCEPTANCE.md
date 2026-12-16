# USS Race Portfolio and Results: R2 experience acceptance

Date: 2026-12-16 WIB. Status: proposed engineering handover, not implemented or approved for release.
Source baseline: `91275068bece0235f2174ea506e1184b58dffe28`. Authority: owner-supplied Master Handover V3.0 sections 2-4, 6-11, 13-15 and owner rules of 16 December. R1A/R1B acceptance proposed in PR #36; this independent documentation PR does not require merging it first. Functional R2 requires accepted R1 and owner approval of result review permissions (D08), privacy/retention (D09) and rendered composition (D16).

## 1. Observed baseline and boundaries

Current remote main tree has 1,546 entries, no dedicated race journey, race results or portfolio feature/service route. Existing MY USS entry point uses app/dashboard/page.tsx, features/member-dashboard/components/DashboardScreen.tsx and DashboardOverview.tsx. MemberSummaryPanels.tsx and DashboardRegistrations.tsx represent community attendance and registration, not external race history. Preserve those surfaces and the permanent Member Card, approved dark authentication, homepage, scanner and Control Room. Do not change attendance totals, community streaks or event registrations when a member records or corrects an external result. Existing data-rights services and member shell are integration anchors for Claude; no new profile or identity. Local worktrees, authenticated preview and rendered public web pages are inaccessible for this task.

## 2. Member experience (Claude implementation)

| Proposed screen | First-glance question / primary action | Acceptance |
| --- | --- | --- |
| RJ-04 /dashboard/races?view=history | How did my races go? / View result | Past own race entries, date, category, road/trail, target benchmark, outcome, duration if finished, provenance and comparison if available. Filter by discipline, period and category; chronological stable pagination; no community attendance or public ranking. |
| RJ-03 entry detail / result | What was my race outcome? / Report result | After event, choose Finished, Did not finish (DNF), Did not start (DNS); require positive duration only for Finished, optional rank/category size and official result evidence link. Show pre-race target separately; no fabricated time for DNF/DNS. |
| Result edit | What needs correcting? / Save correction | Display current value and version; explicitly confirm correction and that prior verification no longer applies. Retain reviewed history subject to approved retention. Stale conflict offers reload/review, never silently overwrite or replay. |
| Personal best summary | Which comparable races were my fastest? / View history | Finished results grouped by discipline and exact distance; provenance on each record. For trail use "Distance best" and explain terrain/elevation/course differences. No cross-distance conversion or road/trail comparison. |
| Staff result review | Does the evidence support this result? / Review result | Proposed super-admin capability with reauth, evidence, reason and reviewed result version; ordinary admin/crew denied by default. Source review of catalog is not verification of individual results. No scraping, no public roster. |

Reuse existing USS shell, square panels, #070707/#141414/#FF3B21 tokens, Arial UI and tabular duration, Impact sparingly. One primary action per screen; list/detail on desktop, labelled stacked cards on mobile. Place outcome and provenance adjacent to race time, target delta below, and evidence/review action near context. No color-only meaning or celebratory treatment that penalizes DNF/DNS. Preserve Member Card one interaction away. Compare actual rendered list-first and summary-first layouts with owner before material composition changes. No new chart dependency. Show precise data and units, accessible chart/table alternatives if history trends are approved.

## 3. Result and comparison contract

- A result is self-reported until separately reviewed. Official catalog link, result evidence link and verified individual result are distinct concepts. Show provenance per result, not a generic badge on the runner. Editing a result resets its verification; review must bind to exact current result version. Proposed result review authority requires D08 approval.
- Duration stored as positive integer seconds for finished outcomes, not SQL time-of-day; hours may exceed 24. MM/SS 0-59, no 24-hour cap, proposed upper bound subject to review. DNF/DNS have no actual finish time, rank or target delta fabricated. Validate supplied ranking/category size against approved semantics; do not infer missing values.
- Freeze benchmark to latest valid target revision before published race start. If date/start time or category-specific start is ambiguous, Claude and owner must settle cutoff semantics before comparison; never infer an instant from date alone. Later edits must not rewrite historical benchmark. If no reliable frozen duration exists or finish-only selected, no numeric delta.
- Proposed display convention: delta = actual_seconds - frozen_target_seconds. Negative means faster than target; positive slower. Format as absolute elapsed difference plus descriptive words ("12 min faster than target", "8 min slower than target"), not a judgment. Zero = "On target". A finish-only goal may show "Finished" but not a time comparison.
- PB groups by exact numeric distance in metres and discipline (e.g. 21097.5, 42195). Use actual elapsed duration from finished results only, show self-reported vs verified. Trail course conditions mean distance-best is not comparable route performance. Do not infer fitness, readiness or coaching intensity from PB. Proposed equal-time tie display: show co-best results or a deterministic stable list, owner to confirm. No public leaderboard.
- Result evidence URL is optional, safe HTTPS external link, escaped and opened with noopener/noreferrer; validation follows approved source policy. No server fetch, scrape, embedding, raw URL in logs or claim of verification by URL presence. Missing data is unknown, not zero.

Draft English presentation text: "Report your result", "Finished", "Did not finish (DNF)", "Did not start (DNS)", "Self-reported", "Verified result", "Verification no longer applies to this edited result", "Target at race start", "No time comparison available", "Distance best (trail courses differ)". Copy only for matching authoritative states. Never display "Verified" before current-version review succeeds.

## 4. Independent synthetic acceptance oracle

All fixtures fictional and for test only. Durations in seconds (shown HH:MM:SS); category distance is exact, not rounded display label.

| Fixture | Discipline / distance | Frozen target | Actual / outcome | Expected comparison |
| --- | --- | --- | --- | --- |
| A | Road 21097.5m | 7200 (02:00:00) | 7080 Finished | 120 seconds faster |
| B | Road 21097.5m | 6900 (01:55:00) | 6900 Finished | On target; road half best among A/B |
| C | Trail 21097.5m | 9000 (02:30:00) | 9480 Finished | 480 seconds slower; separate trail distance-best |
| D | Road 42195m | 14400 (04:00:00) | DNF, null | No finish time or delta |
| E | Trail 50000m | finish-only | DNS, null | No finish time or delta |
| F | Trail 100000m | 108000 (30:00:00) | 104400 Finished | 3600 seconds faster; hours beyond 24 |
| G | Road 10000m | finish-only | 3000 Finished | Finished, no numeric target delta |
| H | Road 21097.5m | 7200 frozen; 6600 post-start edit | 7080 Finished | Still 120 seconds faster, not 480 slower |

For A-H in one synthetic member scope: 8 results, 6 finished, 1 DNF, 1 DNS; 5 numeric deltas (A/B/C/F/H), one finish-only finish (G). Road half best is B at 6900s; H ties A at 7080s, not B. Trail half remains independent of road half; marathon DNF is not a zero-time PB. After editing B from 6900 to 7300, verification resets and A/H tie for road-half best. Do not claim B remains verified or mutate old review evidence. On unavailable read, show unavailable rather than 0. Paginating limit=1 must not change full-scope summary counts. Exact distance 21097.5 differs from 21098; decimal category identity must not be rounded in computation. Validate missing target, missing evidence, ambiguous start, postponement, duplicate submission, stale version, unknown write response and cross-owner access.

## 5. Claude engineering handover and release gates

Proposed service anchors: existing R1 domain plus submitOwnResult, verifyResult, own race detail/history and purpose-limited Race Hub runner detail. Proposed logical entities race_results (unique entry_id, version, outcome, duration, evidence and provenance), race_result_reviews (reviewed_version, decision, evidence, reason and actor), race_target_revisions. Use actual R1 contracts after inspection. No migration number reserved, no executable schema in this document. Member identity derives from verified actor; self-only reads and mutations. Proposed races.results.verify restricted to super admin by default and reauth; current permission recheck after waits, direct-ID denial, audited review, no private health or partner visibility. Use one transaction and expected version; result edit and verification reset atomic, operation identity/reconciliation on lost reply. Do not add blind retry or automatically verify. Extend own-data export and erasure including target history and review evidence per approved retention. No raw personal data in audit/logs or fixtures.

R2 follows accepted R1; require owner decision on timing ambiguity, tie presentation, ranking validity and review permission. Synthetic tests cover independent comparison/PB totals, verification reset, duplicate/stale/uncertain write, DNF/DNS null, long duration, decimal category, revised target, review race/actor access, erasure/export and unchanged community attendance/streak/RSVP. Bounded history/pagination, set-based counts, no cross-user shared cache, no unbounded query. Use V3.0 isolated scale envelope (100k results), measure actual query latency, payload, plans and errors; no production load test or capacity claim. Run repository gates and existing public/auth/card/attendance/scanner/CMS regressions. Capture actual 390x844 and 1440x900 screenshots plus 320/768/1920, keyboard, screen reader, focus, contrast, 200% zoom, reduced motion, long times and slow network. Owner approves meaningful design composition. No screenshot or local build executed here.

ChatGPT changes only this Markdown; no implementation, config, database, tests, secrets, real member data or production writes. Exact candidate CI green and independent Vercel READY preview required before merge. Vercel direct access previously blocked; public page retrieval unavailable. Next: review real R1/R2 preview when available and targeted public/member text or CSS improvements with evidence.
