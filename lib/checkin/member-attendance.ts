import "server-only";
import { requireActiveAccount } from "@/lib/auth/guards";
import { query } from "@/lib/db";

type AttendanceEntry = {
  id: string;
  title: string;
  checkedInAt: string;
};
type AttendancePage = { entries: AttendanceEntry[]; total: number; streak: number; next: string | null };
const pageSize = 10;

function readCursor(input: unknown): { at: string; id: string } | null {
  if (typeof input !== "string" || input.length > 110) return null;
  const [at, id] = input.split(",");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(at) || !Number.isFinite(Date.parse(at)) ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  return { at, id };
}

export async function readOwnAttendance(cursorInput: unknown): Promise<AttendancePage | null> {
  try {
    const account = await requireActiveAccount();
    const cursor = readCursor(cursorInput);
    const [result] = await query<{ entries: AttendanceEntry[]; total: number; streak: number }>(
      "WITH own AS MATERIALIZED (" +
      " SELECT c.id,c.checked_in_at,e.title FROM uss.event_registrations r" +
      " JOIN uss.check_ins c ON c.registration_id=r.id AND c.event_id=r.event_id" +
      " JOIN uss.events e ON e.id=c.event_id" +
      " JOIN uss.accounts a ON a.id=r.account_id AND a.status='active' AND a.email_verified_at IS NOT NULL" +
      " WHERE r.account_id=$1" +
      "), weeks AS (" +
      " SELECT DISTINCT (date_trunc('week',statement_timestamp() AT TIME ZONE 'Asia/Jakarta')::date -" +
      " date_trunc('week',checked_in_at AT TIME ZONE 'Asia/Jakarta')::date)/7 AS delta" +
      " FROM own WHERE checked_in_at<=statement_timestamp()" +
      "), ranked AS (" +
      " SELECT delta,row_number() OVER(ORDER BY delta)-1 AS position,min(delta) OVER() AS first FROM weeks" +
      "), page AS (" +
      " SELECT * FROM own WHERE $2::timestamptz IS NULL OR (checked_in_at,id)<($2::timestamptz,$3::uuid)" +
      " ORDER BY checked_in_at DESC,id DESC LIMIT $4" +
      ") SELECT (SELECT count(*)::int FROM own) AS total," +
      " (SELECT count(*)::int FROM ranked WHERE first<=1 AND delta=first+position) AS streak," +
      " (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title," +
      " 'checkedInAt',to_char(checked_in_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"'))" +
      " ORDER BY checked_in_at DESC,id DESC),'[]'::jsonb) FROM page) AS entries",
      [account.id, cursor?.at ?? null, cursor?.id ?? null, pageSize + 1],
    );
    if (!result) return null;
    const entries = result.entries.slice(0, pageSize);
    const last = entries.at(-1);
    return {
      entries, total: result.total, streak: result.streak,
      next: result.entries.length > pageSize && last ? last.checkedInAt + "," + last.id : null,
    };
  } catch {
    return null;
  }
}
