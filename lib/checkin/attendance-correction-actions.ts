"use server";

// 036 step 3: attendance corrections. Super admins only (checked here in SQL and again inside
// uss.correct_attendance). Writes go only through that routine, which records before/after,
// actor, time and reason in check_in_corrections and an audit row. Nothing is deleted.
import { requirePermission } from "@/lib/authz/guards";
import { AccountError } from "@/lib/auth/errors";
import { AuthorizationError } from "@/lib/authz/errors";
import { query } from "@/lib/db";
import { requireRecentSignIn } from "@/lib/authz/reauth";
import { logEvent } from "@/lib/observability/logger";
import { PassError } from "@/lib/passes/pass-errors";
import { memberScan } from "@/lib/passes/pass-validation";
import type {
  AttendanceState, CorrectionHistoryEntry, CorrectionParticipant, CorrectionResult, CorrectionRun,
} from "./attendance-correction-types";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);

const superAdmin = `SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id=a.id
  JOIN uss.roles role ON role.id=ar.role_id
  WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL AND role.code='super_admin'`;
const iso = (column: string) => `to_char((${column}) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function failure(error: unknown, operation: string): { ok: false; code: string } {
  if (error instanceof PassError) return { ok: false, code: "MEMBER_BARCODE_INVALID" };
  if (error instanceof AccountError || error instanceof AuthorizationError) return { ok: false, code: error.code };
  logEvent("error", "scanner.failure", { stage: operation, cause: error });
  return { ok: false, code: "SERVER_ERROR" };
}

/** Whether the signed-in account may correct attendance (used only to show the entry link). */
export async function canCorrectAttendance(): Promise<boolean> {
  try {
    const { account } = await requirePermission("events.manage");
    return (await query(superAdmin, [account.id])).length > 0;
  } catch {
    return false;
  }
}

/** The run, an optional exact participant (Member Card or USS ID) and the run's last 50 corrections. */
export async function readAttendanceCorrections(input: { eventId: string; value?: string | null }): Promise<CorrectionResult<{
  run: CorrectionRun; participant: CorrectionParticipant | null; history: CorrectionHistoryEntry[];
}>> {
  try {
    const { account } = await requirePermission("events.manage");
    if (!validId(input?.eventId)) return { ok: false, code: "EVENT_VALIDATION_ERROR" };
    const value = typeof input.value === "string" ? input.value.trim() : "";
    const scan = value ? memberScan({ eventId: input.eventId, value }) : null;
    if (scan?.malformed) return { ok: false, code: "MEMBER_BARCODE_INVALID" };
    const [row] = await query<{ authorized: boolean; run: CorrectionRun | null; participant: CorrectionParticipant | null; history: CorrectionHistoryEntry[] | null }>(`
      WITH authority AS MATERIALIZED (${superAdmin}),
      run AS MATERIALIZED (
        SELECT e.id, e.title, e.timezone, ${iso("COALESCE(e.checkin_opens_at,e.starts_at)")} AS "opensAt",
          ${iso("COALESCE(e.checkin_closes_at,e.ends_at)")} AS "closesAt"
        FROM uss.events e WHERE e.id=$2 AND EXISTS(SELECT 1 FROM authority)
      ), participant AS MATERIALIZED (
        SELECT r.id AS "registrationId", COALESCE(NULLIF(trim(a.display_name),''),uss.format_member_number(a.member_number)) AS name,
          uss.format_member_number(a.member_number) AS "memberId", r.status AS "registrationStatus",
          CASE WHEN c.id IS NULL THEN 'not_attended' WHEN c.voided_at IS NOT NULL THEN 'corrected' ELSE 'attended' END AS state,
          ${iso("c.checked_in_at")} AS "checkedInAt",
          COALESCE(c.metadata->>'timeSource', CASE WHEN c.id IS NULL THEN NULL ELSE 'scan' END) AS "timeSource"
        FROM run e JOIN uss.event_registrations r ON r.event_id=e.id JOIN uss.accounts a ON a.id=r.account_id
        LEFT JOIN uss.check_ins c ON c.registration_id=r.id AND c.event_id=e.id
        WHERE ($3::text IS NOT NULL AND a.barcode_value=$3::text) OR ($4::bigint IS NOT NULL AND a.member_number=$4::bigint)
      ), history AS (
        SELECT k.id, ${iso("k.created_at")} AS "createdAt", k.operation, k.reason,
          uss.format_member_number(m.member_number) AS "memberId", uss.format_member_number(actor.member_number) AS "actorMemberId",
          (k.before_state IS NOT NULL AND k.before_state->>'voided_at' IS NULL) AS "attendedBefore",
          (k.after_state->>'voided_at' IS NULL) AS "attendedAfter",
          ${iso("(k.after_state->>'checked_in_at')::timestamptz")} AS "checkedInAt",
          COALESCE(k.after_state->'metadata'->>'timeSource','scan') AS "timeSource", k.created_at
        FROM uss.check_in_corrections k JOIN run e ON e.id=k.event_id
        JOIN uss.event_registrations r ON r.id=k.registration_id JOIN uss.accounts m ON m.id=r.account_id
        JOIN uss.accounts actor ON actor.id=k.actor_account_id
        ORDER BY k.created_at DESC, k.id LIMIT 50
      )
      SELECT EXISTS(SELECT 1 FROM authority) AS authorized, (SELECT to_jsonb(run) FROM run) AS run,
        (SELECT to_jsonb(participant) FROM participant LIMIT 1) AS participant,
        (SELECT jsonb_agg(to_jsonb(h) - 'created_at' ORDER BY h.created_at DESC, h.id) FROM history h) AS history`,
      [account.id, input.eventId, scan?.barcode ?? null, scan?.memberNumber ?? null]);
    if (!row?.authorized) return { ok: false, code: "FORBIDDEN" };
    if (!row.run) return { ok: false, code: "EVENT_NOT_FOUND" };
    if (value && !row.participant) return { ok: false, code: "NOT_REGISTERED_FOR_EVENT" };
    return { ok: true, data: { run: row.run, participant: row.participant, history: row.history ?? [] } };
  } catch (error) {
    return failure(error, "correction_read");
  }
}

/** One correction. attendedAt (ISO) only when recording a missing attendance; empty = entry time ("recorded at"). */
export async function saveAttendanceCorrection(input: unknown): Promise<CorrectionResult<{ correctionId: string; state: AttendanceState }>> {
  try {
    const { account } = await requirePermission("events.manage");
    await requireRecentSignIn();
    if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, code: "CORRECTION_INVALID" };
    const v = input as Record<string, unknown>;
    const keys = Object.keys(v).sort().join(",");
    if (keys !== "attendedAt,eventId,operation,reason,registrationId") return { ok: false, code: "CORRECTION_INVALID" };
    if (!validId(v.eventId) || !validId(v.registrationId) || (v.operation !== "void" && v.operation !== "attend")
      || typeof v.reason !== "string" || v.reason.length > 500) return { ok: false, code: "CORRECTION_INVALID" };
    let attendedAt: string | null = null;
    if (v.attendedAt !== null) {
      if (typeof v.attendedAt !== "string" || !Number.isFinite(Date.parse(v.attendedAt))) return { ok: false, code: "CORRECTION_INVALID" };
      attendedAt = new Date(v.attendedAt).toISOString();
    }
    const [row] = await query<{ code: string; correction_id: string | null }>(
      "SELECT code, correction_id FROM uss.correct_attendance($1,$2,$3,$4,$5,$6)",
      [account.id, v.eventId, v.registrationId, v.operation, v.reason, attendedAt]);
    if (!row || row.code !== "OK" || !row.correction_id) return { ok: false, code: row?.code ?? "SERVER_ERROR" };
    return { ok: true, data: { correctionId: row.correction_id, state: v.operation === "void" ? "corrected" : "attended" } };
  } catch (error) {
    return failure(error, "correction_save");
  }
}
