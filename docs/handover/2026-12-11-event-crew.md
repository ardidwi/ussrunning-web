# Event Crew engineering handover

11 December 2026 (WIB). Local branch `codex/event-crew`, based on `origin/main` at `30cfa0a` with the Wave 1 code and checkpoint carried forward as `e18a1bb` and `a4c918b`. Claude owns integration and deployment. This work covered Event Crew. Membership Operations and Security Center remain queued.

## Operator experience and boundaries

An active, verified account with Event Crew opens **Event check-in**. The picker shows at most twenty assigned runs per page. A run link, cursor, lookup, attendance confirmation and recovery read all use current server-side authority. The selected run shows its window. Staff can scan a Member Card or type an exact USS ID to see the selected run's participant status and an eligible approved private photo when available. Lookup leaves attendance untouched. A separate confirmation records attendance once. A failed confirmation requires a status check before another attempt.

Super admins grant the role through the existing member role controls. They then choose a run, enter a reason, and set the assignment expiry. They can revoke access through the same run's assignment page. Version checks reject stale edits. Removing the Event Crew role revokes remaining assignments. A new role grant requires a fresh run assignment. The role grants only `events.checkin`. Independently assigned roles retain their existing capabilities.

## Shared files Claude should review

- `lib/authz/permissions.ts` adds `event_crew` and `events.checkin`. Admin and Super admin keep access to the existing scanner through this permission and retain their existing `events.manage` capabilities. Event Crew receives only `events.checkin`.
- `features/cms/navigation.ts` changes one permission on the existing **Event check-in** link. The rest of the CMS module gates stay with their current permissions.
- `features/permissions/model.ts`, `app/admin/page.tsx` and `components/dashboard/MemberDashboardShell.tsx` admit the narrow capability, route a crew-only account to the assigned-run workspace, separate the super-admin assignment screen, and align the existing links. The crew feature is in `features/check-in/`.
- `features/members-cms/` and `lib/admin-roles/role-types.ts` add the role label, grant/revoke choice and a link to assignment management. The changes reuse existing UI components.
- System Health checks for the 035 assignment table and guards routine execution and assignment write privileges in its runtime evidence.
- `lib/checkin/event-crew-*.ts` owns the server actions and scoped SQL. Lookup and confirmation share the existing event/staff quota. Check-in and its success audit are one transaction. Staff/run operation audits omit raw credentials, contact details and signed URLs.

## Migration and runtime grant plan for Claude's review

1. Confirm 034 is the last applied migration and 035 is still free. Review the ledger, checksum, backup and recovery plan before any persistent work. Keep migrations 001â€“034 intact.
2. Rehearse `035_event_crew_assignments.sql` through the normal migration runner on an approved isolated database after owner signoff. It seeds the role reference, creates expiring/versioned assignments, adds a nullable immutable proof field to attendance, and extends the guarded role routine. It creates zero assignments. Existing attendance and existing pass links have no data backfill. Role removal and account erasure revoke current assignments through the role-delete trigger.
3. After 035, review the runtime grants template and apply the new grant delta before deploying code that uses it. The runtime needs SELECT on `uss.event_crew_assignments` and EXECUTE on `uss.manage_event_crew_assignment`. Its existing broad table-grant template explicitly revokes INSERT/UPDATE for assignments. Verify direct assignment writes, account-role writes and history changes are denied.
4. Rehearse role and assignment grant/revoke, unassigned-event checks, revoked access in an open session, and two independent PostgreSQL sessions attempting the same attendance. Verify existing admin Member Card and Event Pass paths, and take the owner-approved rollout path. A forward recovery can revoke the Event Crew role or its assignments and remove product entry-point access while preserving audit history and recorded attendance.

## Owner decisions before rollout

- Approve the use of Member Card and exact USS ID as attendance evidence for assigned Crew, as specified in the role design. Crew attendance stores the credential type without the raw code or a manufactured pass.
- Choose the first pilot run, staff roster and assignment expiry. Protect against shared staff logins. The assignment requires an explicit expiry but supplies no business default.
- Confirm who can correct attendance after an event and how long crew assignments and associated audit history should be retained. Corrections, retention jobs, and Crew walk-in operations are outside this package. Existing admin walk-ins follow the Wave 1 flow.

Codex validation used local PGlite and local synthetic browser fixtures. No Neon connection, branch, persistent migration, real role grant, push or deploy was performed.
