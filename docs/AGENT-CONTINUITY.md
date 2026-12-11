# USS Running engineering continuity

Updated 11 December 2026 (WIB). Codex is the temporary lead while Claude Code is unavailable. The Product Owner retains authority for main integration, production writes and business decisions.

## Baseline and ownership

- The local candidate branch is `codex/business-integrity`, checked out under `~/.codex/worktrees/business-integrity/ussrunning-web`, based on `b330b8af44bb7f9582718bfe3bd42db2a797aa0c`. [GitHub quality and browser checks](https://github.com/ardidwi/ussrunning-web/actions/runs/48678219922) passed on that baseline. No live checks were run for this work.
- Preserve other checkouts, especially the dirty `uss-phase-a` and `uss-resilience` handoffs. The root main checkout predates this candidate. Open [#35](https://github.com/ardidwi/ussrunning-web/issues/35) tracks provider-only identities and the member-number decision, [#34](https://github.com/ardidwi/ussrunning-web/issues/34) tracks SEO handover, and [#31](https://github.com/ardidwi/ussrunning-web/issues/31) tracks migration rehearsal.
- Wave 1 owns the scanner feature, check-in services and their synthetic coverage. Existing scanner permissions, photo delivery and migration 033 are baseline contracts. No migration execution or production writes are authorized.
- Wave 2 owns Event Crew, Membership Operations and the Security Center design implementation after Wave 1 validation. Wave 3 owns notification operations, event reporting, targeted CMS improvements and the public and member experience. Verify existing features before changing any of them.

## Wave 1 checkpoint

- CX-01, CX-02 and CX-03 are validated at `5047122124edf2aac3f413c34d60889d7d2808a2`. The scanner uses a dedicated scoped status read and distinguishes saved registrations from confirmed attendance. Dependency tree, audit, lint, standalone typecheck and build passed, along with 1,371 unit, 33 public browser and 60 signed-in browser tests. The resumed focused runs passed at 54 status/frontend and 58 check-in/walk-in tests.
- The local `origin/main` ref advanced to `30cfa0a` with migration 034 for photo-rejection emails. Wave 1 requires no migration. Carry its commit forward locally in a new worktree from current main. The Product Owner retains integration and deployment authority.
- Begin CX-04 with expiring assignments and an exact participant lookup. The write capability must enforce the same scope and is subject to the card and USS ID evidence decision described in the [Event Crew design](design/EVENT-CREW-ROLE.md).

## Event Crew handoff

- Active candidate is `codex/event-crew` under `~/.codex/worktrees/event-crew/ussrunning-web`, based on `30cfa0a`. Wave 1 stays committed separately on `codex/business-integrity`. The candidate carries its local scanner fixes as `e18a1bb`.
- Event Crew is the last package authorized for this assignment. See the [Event Crew handover](handover/2026-12-11-event-crew.md) for the local implementation, migration plan and owner rollout decisions. Claude owns rehearsals, production migration, main integration and deployment after the appropriate approvals.

See the [Wave 1 handover](handover/2026-12-11-wave-1-business-integrity.md) and the [business function audit](audits/BUSINESS-FUNCTION-AUDIT-2026-12.md) for acceptance criteria and evidence.
