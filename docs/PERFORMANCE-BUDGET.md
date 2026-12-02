# Performance budget and query evidence (D5.5)

All measurements were taken locally: an in-memory PGlite database seeded with synthetic data, and a
local `next build` + `next start`. None was taken against Neon production or a deployed site.

## 1. Public-page budget

The budget is measured with `scripts/performance/measure-home.cjs` on a local production build,
using Chrome, after 5 s of page life. The tool refuses non-localhost origins.

| Metric | Desktop 1440×900 | Mobile 375×812, 4x CPU |
| --- | --- | --- |
| LCP | ≤ 1500 ms | ≤ 2500 ms |
| CLS | ≤ 0.05 | ≤ 0.05 |
| Long-task excess over 50 ms in the first 5 s (TBT proxy) | ≤ 300 ms | ≤ 600 ms |
| Transferred JS on first load | ≤ 200 KB | ≤ 200 KB |
| Hero canvas frame rate, idle | ≥ 50 fps | ≥ 45 fps |
| Hero canvas frame rate, while scrolling the motion story | ≥ 50 fps | ≥ 45 fps |

### Measured on 2026-12-02 (after the particle-only hero refinement)

Raw output is in `docs/hardening-evidence/public-pages-local-prod.jsonl`.

| Page / profile | LCP | CLS | Long-task excess (count) | JS KB | Idle fps | Scroll fps | Within budget |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` desktop | 676 ms | 0 | 407 ms (3) | 164 | 57 | 56 | **No:** long tasks |
| `/` mobile 4x | 632 ms | 0 | 1417 ms (11) | 155 | 55 | 37 | **No:** long tasks, scroll fps |
| `/stories` desktop | 128 ms | 0 | 0 | 148 | 60 | 60 | Yes |
| `/stories` mobile 4x | 320 ms | 0 | 277 ms (2) | 140 | 60 | 60 | Yes |
| `/runs` desktop | 120 ms | 0 | 0 | 148 | 60 | 60 | Yes |
| `/runs` mobile 4x | 296 ms | 0 | 172 ms (1) | 140 | 60 | 60 | Yes |

The particle hero loads fast: LCP and CLS are well inside budget, and JS weight is no different from
other pages. Its continuous canvas work, however, produces long tasks during the first seconds. On
throttled mobile, scrolling through the motion story drops to about 37 fps.

This lane did not change the hero; it belongs to the home/hero owner. Ways to bring it within budget:

- Spread particle generation across frames, or pre-compute it in an idle callback.
- Lower the mobile particle budget below 1,300, or pause updates while the hero is off screen.
- Cap the device pixel ratio at 1.5 on mobile.

## 2. Query plans: list and quota queries

`scripts/performance/query-plans.mjs` loads the real repository modules, so it measures the same SQL
that production runs. It seeds 20k accounts, 200 events with 50k registrations and about 24k
check-ins, 60k notification intents, 6k media assets, 3k stories and 150k audit rows. It then
records `EXPLAIN (ANALYZE)` on the pre-hardening schema (≤ 028) and with 029 applied.

PGlite is single-process WASM, so absolute times are relative. The plan shapes are the evidence.
Raw output is in `docs/hardening-evidence/query-plans-scale1.txt`.

| Query | ≤ 028 | With 029 | Change |
| --- | --- | --- | --- |
| Notifications operations list, first page | 620 ms: Seq Scan + Sort over 60k rows | 3.0 ms: Index Scan `notification_v1_list_idx` | **New index** |
| Notifications, failed filter | 149 ms: Seq Scan + Sort | 4.0 ms: Index Scan | Same index |
| Stories managed page, no status filter | 92 ms: Seq Scan on stories and media_assets + 3 sorts | 2.4 ms: Index Scan `stories_managed_recent_idx` | **New index** |
| Member lookup 30/minute quota count | 230 ms: Seq Scan over the actor's audit rows | 0.14 ms: Index Scan `audit_actor_time_idx` | **Predicate** (no index) |
| Members directory first page | Index `accounts_created_page_idx` | Same | None needed |
| Members display-name prefix search | Index plus filter | Same | None needed |
| Participants roster (one event) | Bitmap `registrations_event_status_idx` + sort of one event | Same | None needed |
| Media library page | Index `media_library_page_idx` | Same | None needed |
| Audit page (30 days) | Index `audit_created_idx` | Same | None needed |
| Own attendance page | Index `registrations_account_date_idx` → `check_ins_registration_id_key` | Same | None needed |

Rejected candidates and N+1 review:

- No other list query read a whole table at this scale, so no other index was added.
- Participant identities, media usage counts and the attendance stats each run one bounded query per
  page, not one per row. The media library computes usage counts with one query for the whole page.
- Every list query uses keyset pagination on `(timestamp, id)`.
- Remaining sequential scans are on small reference tables (`roles`, `categories`, `tags`,
  `story_bylines`). They are expected and cheap.

Why the predicate change is safe: `clock_timestamp()` is volatile, so PostgreSQL cannot use it as an
index bound. The quota count therefore read every audit row of the actor and filtered afterwards.
Each quota query now also has `created_at > statement_timestamp() - <window>`. Because
`statement_timestamp() <= clock_timestamp()`, that bound is implied by the original one: the same
rows match and the quota semantics do not change. The bound is stable, though, so the planner
range-scans one window. `tests/hardening-rate-limit.test.mjs` asserts that both index-eligibility
and result equality hold.

Run it again with:

    node --liftoff-only --wasm-num-compilation-tasks=1 scripts/performance/query-plans.mjs --scale=1

Use `--scale=0.05` for a quick check.
