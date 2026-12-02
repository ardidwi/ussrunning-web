# Attendance semantics (D4.3)

Status: implemented by the Settings & Ops lane (wave 3). Source of truth in code:
`ATTENDANCE_STATS_SQL` in `lib/member/dashboard-summary.ts`. Tests: `tests/member-attendance.test.mjs`.

## What counts as attendance

- **Attendance is a check-in, never a registration.** A run counts only when a row exists in
  `uss.check_ins` for one of the member's own registrations (created by the Event Pass scanner,
  D4.2). Registering, confirming, waitlisting or holding an Event Pass does not count.
- **One run per event.** `check_ins.registration_id` is unique, and a member has at most one
  registration per event, so a repeated scan never counts twice.
- **Cancellation after check-in still counts.** If a registration is cancelled after the member
  was checked in, the check-in stays counted (the member was physically there). The history shows
  "registration later cancelled; attendance still counts". A registration cancelled *before* the
  run has no check-in and never counts.
- **Future timestamps are ignored** (`checked_in_at <= statement time`), as a guard against clock skew.

## Weekly streak

- Weeks start **Monday 00:00 in Asia/Jakarta (WIB)**, regardless of the event's own timezone.
- A week is active when it contains at least one counted check-in.
- The streak is the number of consecutive active weeks ending in the **current week or the
  previous week**. A streak is therefore not broken during the current week until a full week is
  missed. Example: active this week, last week and the week before → 3. Active only two weeks ago → 0.

## Privacy and bounds

- Every query is scoped to the signed-in, active, verified account (`requireActiveAccount`);
  no account id is ever taken from the request.
- History is keyset-paginated (10 per page, cursor `"<timestamp>,<check-in id>"`); a malformed
  cursor restarts at the newest page.
- Recent activity on the dashboard is bounded to 8 items and only includes the member's own
  registrations, check-ins and own profile/account actions (`account.activated`,
  `member.profile.updated`, `member.avatar.uploaded`, `member.communication_preferences.updated`,
  `data_rights.export.generated`). Staff actions, reviews and lookups are never shown.
- Each dashboard section (next run, attendance, activity) fails independently and shows
  "Unavailable right now" instead of a misleading zero.
