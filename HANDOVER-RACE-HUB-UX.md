# Race Hub P1 UX handover

Local worktree `uss-race-hub-ux`, branch `local/race-hub-ux`, fetched base `0799250`. This is a delegated package for the integration lead.

## Changes

- **Member activity.** The former Month tab uses a Jakarta calendar default, month/year controls, automatic URL-backed Road/Trail and member status filters, reset and explicit result states. Navigation between months and back from a cohort keeps the activity filters. Headline counts still come from the full authorized monthly cohort. Only the cards are paged.
- **Race catalog.** A separate staff list defaults to Published and includes undated editions. Staff can search name or city, filter discipline, date or publication status, sort and page through the result. Date filters use the edition start date, inclusive. The same edition can have distinct categories at an identical distance. Details are read-only and expose the catalog DTO, with no runner identities or publishing actions.
- **Permissions and privacy.** Both catalog reads reuse `races.read`, the existing switch behavior and a role/account check in SQL. The catalog masks counts below five, including zero, to keep the hidden state uniform. Existing staff activity counts, authorized cohorts and member Popular suppression retain their prior scope. Member search continues to exclude drafts.
- **Failure handling.** A filter without matches, a month with no member activity and a failed data load have separate messages and actions. Retry retains the active query.

## Files

| Area | Files |
| --- | --- |
| Admin routes and controls | `features/race-hub/RaceHubWorkspace.tsx`, `RaceCatalogView.tsx`, `ActivityFilters.tsx`, `HubNavigation.tsx`, `hub-query.ts` |
| Responsive styles | Race Hub section of `features/race-journey/races.css` |
| Staff queries and types | `lib/races/race-repository.ts`, `race-service.ts`, `race-types.ts` |
| Tests | `tests/race-hub-ux.test.mjs`, `tests/race-popular-db.test.mjs`, `e2e/signed-in/race-hub-ux.spec.ts` |

## Validation and evidence

**Status at rescue (Claude, 2026-12-17 ~14:55 WIB): UNVERIFIED.** Codex ran out of usage during "Validating harness checks" and never recorded a result. Nothing below was run against this WIP:

- `tests/race-hub-ux.test.mjs` (new) and the additions to `tests/race-popular-db.test.mjs`
- `e2e/signed-in/race-hub-ux.spec.ts` (new, needs `USS_E2E_RACE_HUB_UX=1`)
- lint, typecheck, full `test:ci`, build, `test:e2e`, the full `test:e2e:signed-in`
- the 390x844 / 1440x900 after screenshots and the 320/768/1920 overflow checks

The before PNGs under `test-results/race-hub-ux/before/` (git-ignored) were left in place.

The lead's before evidence at `0799250` was captured in the signed-in synthetic harness at 390×844 and 1440×900 and saved as full-page PNGs. Copies are in `test-results/race-hub-ux/before/`. There is no baseline Race catalog tab. The focused after run uses synthetic records in the same harness and opens Race Hub via the existing Super Admin staff preview. It does not use the race-seed helper that enables the switches. Its evidence target is `test-results/race-hub-ux/after/`.

Focused browser command uses the existing signed-in config with the process-local fixture opt-in `USS_E2E_RACE_HUB_UX=1`: `npm run test:e2e:signed-in -- e2e/signed-in/race-hub-ux.spec.ts --workers=1`.

## Open questions and P2 notes

- No owner decision blocks the P1 source changes. The lead should verify operational acceptance for the normal Admin role on the integration candidate, including deployed runtime read privileges under the existing grants. This package uses the existing tables and requires no schema or grant changes.
- Date filtering uses dates as stored in the catalog. Undated editions appear in All dates and fall outside a bounded range. Consider alternate sort or date semantics only if staff feedback calls for them.
- Pagination is stable by date and edition ID. Revisit sort/index performance if the catalog grows substantially.
- Editing, bulk publishing, and changes to cohort access remain separate work. Integration and deployment remain with the lead.
