import "server-only";
import { requireActiveAccount } from "@/lib/auth/guards";
import { query } from "@/lib/db";
import { readAttendanceStats, type AttendanceStats } from "@/lib/member/dashboard-summary";

/**
 * D4.3 own attendance history. Scoped to the signed-in active account only; keyset pagination
 * (10 per page) on (checked_in_at, id). Counting semantics live with ATTENDANCE_STATS_SQL in
 * lib/member/dashboard-summary.ts and docs/ATTENDANCE-SEMANTICS.md.
 */
export type AttendanceEntry = { id: string; title: string; checkedInAt: string; registrationCancelled: boolean };
export type AttendancePage = { entries: AttendanceEntry[]; stats: AttendanceStats; next: string | null };
export const ATTENDANCE_PAGE_SIZE = 10;

/** Cursor is "<ISO micro timestamp>,<uuid>"; anything else restarts at the newest page. */
export function readAttendanceCursor(input: unknown): { at: string; id: string } | null {
  if (typeof input !== "string" || input.length > 110) return null;
  const [at, id, extra] = input.split(",");
  if (extra !== undefined || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(at ?? "") || !Number.isFinite(Date.parse(at)) ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id ?? "")) return null;
  return { at, id };
}

export async function readOwnAttendance(cursorInput: unknown): Promise<AttendancePage | null> {
  try {
    const account = await requireActiveAccount();
    const cursor = readAttendanceCursor(cursorInput);
    const [rows, stats] = await Promise.all([
      query<AttendanceEntry>(
        `SELECT c.id, e.title, to_char(c.checked_in_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "checkedInAt",
           (r.status='cancelled') AS "registrationCancelled"
         FROM uss.check_ins c
         JOIN uss.event_registrations r ON r.id=c.registration_id AND r.event_id=c.event_id
         JOIN uss.events e ON e.id=c.event_id
         WHERE r.account_id=$1 AND c.voided_at IS NULL AND c.checked_in_at<=statement_timestamp()
           AND ($2::timestamptz IS NULL OR (c.checked_in_at,c.id)<($2::timestamptz,$3::uuid))
         ORDER BY c.checked_in_at DESC, c.id DESC LIMIT $4`,
        [account.id, cursor?.at ?? null, cursor?.id ?? null, ATTENDANCE_PAGE_SIZE + 1],
      ),
      readAttendanceStats(account.id),
    ]);
    const entries = rows.slice(0, ATTENDANCE_PAGE_SIZE);
    const last = entries.at(-1);
    return { entries, stats, next: rows.length > ATTENDANCE_PAGE_SIZE && last ? last.checkedInAt + "," + last.id : null };
  } catch {
    return null;
  }
}
