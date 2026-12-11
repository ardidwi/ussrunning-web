# Wave 1 business integrity handover

11 December 2026 (WIB). Branch `codex/business-integrity`. Source baseline `b330b8a`. Wave 1 implementation commit `5047122124edf2aac3f413c34d60889d7d2808a2`. At handover the local `origin/main` ref had advanced to descendant `30cfa0a`, which adds migration 034 for photo-rejection notifications.

## What changed

- **CX-01.** A separate status action resolves the selected run and exact credential. It checks a live staff role and spends one attempt from the existing actor and event allowance. It writes only allowance and outcome audit records. It returns neither member identity nor photos. Staff can retry after an eligible check-in is confirmed absent. Unavailable status keeps the attempt unresolved. Successful ordinary scans still use the approved private photo path.
- **CX-02.** Walk-in admission still reserves one confirmed `walk_in` registration under the existing account, role and event lock order. It checks signing and allowance before reserving the place. Admission and completion together spend one attempt. If check-in subsequently fails, the scanner reports the saved registration and staff reconcile attendance before retry. An existing saved registration remains in capacity. Walk-ins remain off by default and migration 033 is unchanged.
- **CX-03.** The signed-in community run spec simulates a failed check-in reply, confirms that attendance is absent after the status read, and requires a separate staff click to proceed. The rest of the lifecycle still checks authorized identity, a duplicate legacy pass, the member's attendance history, cancellation and availability.

The two-step design keeps the existing reservation durable and observable. A single transaction would couple admission, pass creation and attendance and require fresh evidence for the migration 033 notification triggers and lock order. Any later decision to release a saved reservation belongs in the event owner's policy.

## Validation

| Gate | Result |
| --- | --- |
| Locked dependency install | 603 packages installed from the lockfile, with the host's Node 26 and install scripts disabled. |
| Dependency tree and audit | Passed on Node 22.23.5. npm audit reported zero vulnerabilities. |
| ESLint and standalone typecheck | Passed on Node 22.23.5. ESLint reported 68 warnings and zero errors. |
| Full unit suite | 1,371 passed, zero failed on Node 22.23.5. |
| Public and signed-in Playwright | 33 public and 60 signed-in passed using loopback and synthetic services. |
| Build | Passed with external provider bindings disabled. |
| Focused reruns after the interruption | 54 status, frontend and private-photo tests and 58 check-in and walk-in tests passed. |
| Whitespace review | Passed before commit. |

The first fixture attempted to delete a pass already referenced by the outbox. The corrected fixture starts without a pass and constructs the human USS ID from the member number. Full logs are under `node_modules/.cache/uss-gates/` in this worktree. The lifecycle artifacts in `test-results/signed-in/` capture reconciliation and explicit retry.

## Remaining risks and next work

PGlite checks production SQL, lock commands and concurrent request outcomes with serialized database transactions. Physical scanners, independent PostgreSQL connection contention and real object storage still need isolated preview verification. No repository migration ran against persistent data, and this branch was neither integrated into main nor deployed. The next package is the Event Crew role in a separate candidate based on current main with the Wave 1 commit carried forward locally.
