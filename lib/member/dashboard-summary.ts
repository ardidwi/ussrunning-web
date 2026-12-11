import "server-only";
import { requireActiveAccount } from "@/lib/auth/guards";
import { query } from "@/lib/db";

/**
 * 6.5 / D4.3 member overview data. Every query is scoped to the signed-in, active, verified
 * account (requireActiveAccount); no caller-supplied identity. Each section fails independently
 * so "zero" and "unavailable" are never confused.
 *
 * Semantics (documented in docs/ATTENDANCE-SEMANTICS.md):
 * - Attendance = rows in uss.check_ins for the member's own registrations (one per event, enforced
 *   by UNIQUE(registration_id)). Registrations are never counted as attendance.
 * - A check-in stays counted if the registration is cancelled afterwards (the runner was there).
 * - Streak = consecutive Monday-start weeks in Asia/Jakarta with at least one check-in, ending in
 *   the current week or the previous one (a streak is not broken until a full week is missed).
 * - Next run = earliest own *confirmed* registration whose event has not started, in a live,
 *   non-private event status. Pass state is read from the registration's own pass row.
 */
export type SummarySection<T> = { state: "ok"; value: T } | { state: "unavailable" };
export type AttendanceStats = { total: number; streakWeeks: number; lastCheckInAt: string | null };
export type PassState = "active" | "revoked" | "expired" | "none";
export type NextRun = {
  registrationId: string;
  event: { id: string; slug: string; title: string; startsAt: string; timezone: string; venue: string | null };
  pass: PassState;
} | null;
export type ActivityKind =
  | "registered" | "waitlisted" | "registration_cancelled" | "checked_in"
  | "account_activated" | "profile_updated" | "photo_uploaded" | "preferences_updated" | "export_generated";
export type ActivityItem = { id: string; kind: ActivityKind; at: string; title: string | null };
export type MemberDashboardSummary = {
  attendance: SummarySection<AttendanceStats>;
  nextRun: SummarySection<NextRun>;
  activity: SummarySection<ActivityItem[]>;
};

export const ACTIVITY_LIMIT = 8;
const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;
// Only the member's own actions; never reviewer, staff or lookup events.
const OWN_AUDIT_ACTIONS: Record<string, ActivityKind> = {
  "account.activated": "account_activated",
  "member.profile.updated": "profile_updated",
  "member.avatar.uploaded": "photo_uploaded",
  "member.communication_preferences.updated": "preferences_updated",
  "data_rights.export.generated": "export_generated",
};

export const ATTENDANCE_STATS_SQL = `WITH own AS MATERIALIZED (
  SELECT c.id, c.checked_in_at FROM uss.check_ins c
  JOIN uss.event_registrations r ON r.id=c.registration_id AND r.event_id=c.event_id
  WHERE r.account_id=$1 AND c.voided_at IS NULL AND c.checked_in_at<=statement_timestamp()
), weeks AS (
  SELECT DISTINCT (date_trunc('week', statement_timestamp() AT TIME ZONE 'Asia/Jakarta')::date
    - date_trunc('week', checked_in_at AT TIME ZONE 'Asia/Jakarta')::date) / 7 AS delta FROM own
), ranked AS (
  SELECT delta, row_number() OVER (ORDER BY delta) - 1 AS position, min(delta) OVER () AS first FROM weeks
)
SELECT (SELECT count(*)::int FROM own) AS total,
  (SELECT count(*)::int FROM ranked WHERE first <= 1 AND delta = first + position) AS streak,
  (SELECT to_char(max(checked_in_at) AT TIME ZONE 'UTC', ${ISO}) FROM own) AS last`;

async function section<T>(read: () => Promise<T>): Promise<SummarySection<T>> {
  try {
    return { state: "ok", value: await read() };
  } catch {
    return { state: "unavailable" };
  }
}

export async function readAttendanceStats(accountId: string): Promise<AttendanceStats> {
  const [row] = await query<{ total: number; streak: number; last: string | null }>(ATTENDANCE_STATS_SQL, [accountId]);
  if (!row) throw new Error("ATTENDANCE_UNAVAILABLE");
  return { total: row.total, streakWeeks: row.streak, lastCheckInAt: row.last };
}

async function readNextRun(accountId: string): Promise<NextRun> {
  const [row] = await query<{
    registration_id: string; id: string; slug: string; title: string; starts_at: string; timezone: string;
    venue: string | null; pass_status: string | null; pass_expires_at: string | null;
  }>(`SELECT r.id AS registration_id, e.id, e.slug, e.title, to_char(e.starts_at AT TIME ZONE 'UTC', ${ISO}) AS starts_at,
      e.timezone, e.venue_name AS venue, p.status AS pass_status,
      to_char(p.expires_at AT TIME ZONE 'UTC', ${ISO}) AS pass_expires_at
    FROM uss.event_registrations r
    JOIN uss.events e ON e.id=r.event_id
    LEFT JOIN uss.event_passes p ON p.registration_id=r.id
    WHERE r.account_id=$1 AND r.status='confirmed' AND e.starts_at>statement_timestamp()
      AND e.status IN ('published','registration_open','registration_closed') AND e.visibility<>'private'
    ORDER BY e.starts_at, r.id LIMIT 1`, [accountId]);
  if (!row) return null;
  const expired = row.pass_status === "expired" || (row.pass_expires_at !== null && Date.parse(row.pass_expires_at) <= Date.now());
  const pass: PassState = !row.pass_status ? "none" : row.pass_status === "revoked" ? "revoked" : expired ? "expired" : "active";
  return {
    registrationId: row.registration_id,
    event: { id: row.id, slug: row.slug, title: row.title, startsAt: row.starts_at, timezone: row.timezone, venue: row.venue },
    pass,
  };
}

async function readActivity(accountId: string): Promise<ActivityItem[]> {
  // Each branch is bounded before the union; the union is bounded again.
  const rows = await query<{ id: string; kind: string; at: string; title: string | null }>(`
    SELECT id, kind, to_char(at AT TIME ZONE 'UTC', ${ISO}) AS at, title FROM (
      (SELECT r.id::text AS id, CASE WHEN r.status='waitlisted' THEN 'waitlisted' ELSE 'registered' END AS kind,
         r.registered_at AS at, e.title
       FROM uss.event_registrations r JOIN uss.events e ON e.id=r.event_id
       WHERE r.account_id=$1 ORDER BY r.registered_at DESC LIMIT $2)
      UNION ALL
      (SELECT r.id::text || ':cancelled', 'registration_cancelled', r.cancelled_at, e.title
       FROM uss.event_registrations r JOIN uss.events e ON e.id=r.event_id
       WHERE r.account_id=$1 AND r.cancelled_at IS NOT NULL ORDER BY r.cancelled_at DESC LIMIT $2)
      UNION ALL
      (SELECT c.id::text, 'checked_in', c.checked_in_at, e.title
       FROM uss.check_ins c
       JOIN uss.event_registrations r ON r.id=c.registration_id AND r.event_id=c.event_id
       JOIN uss.events e ON e.id=c.event_id
       WHERE r.account_id=$1 AND c.voided_at IS NULL ORDER BY c.checked_in_at DESC LIMIT $2)
      UNION ALL
      (SELECT l.id::text, l.action, l.created_at, NULL
       FROM uss.audit_logs l
       WHERE l.actor_account_id=$1 AND l.action=ANY($3::text[]) ORDER BY l.created_at DESC LIMIT $2)
    ) items ORDER BY items.at DESC, items.id LIMIT $2`,
  [accountId, ACTIVITY_LIMIT, Object.keys(OWN_AUDIT_ACTIONS)]);
  return rows.map(row => ({
    id: row.id,
    kind: (OWN_AUDIT_ACTIONS[row.kind] ?? row.kind) as ActivityKind,
    at: row.at,
    title: row.title,
  }));
}

export async function readMemberDashboardSummary(): Promise<MemberDashboardSummary> {
  const account = await requireActiveAccount();
  const [attendance, nextRun, activity] = await Promise.all([
    section(() => readAttendanceStats(account.id)),
    section(() => readNextRun(account.id)),
    section(() => readActivity(account.id)),
  ]);
  return { attendance, nextRun, activity };
}
