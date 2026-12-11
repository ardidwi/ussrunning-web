import "server-only";
import { getSql, query } from "@/lib/db";
import { avatarSql, type PrivateAvatarRecord } from "@/lib/member/identity-repository";
import { scanLimitConfig } from "./check-in-config";
import { rateSeconds, scanRate } from "./check-in-repository";
import type { CrewParticipant, CrewResult, CrewRun } from "./event-crew-types";

const pageSize = 20;
const authority = `SELECT a.id FROM uss.accounts a
  JOIN uss.account_roles ar ON ar.account_id=a.id
  JOIN uss.roles r ON r.id=ar.role_id
  WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL AND r.code='event_crew'`;
const assignedRuns = `SELECT e.*, COALESCE(e.checkin_opens_at,e.starts_at) AS opens,
  COALESCE(e.checkin_closes_at,e.ends_at) AS closes,
  e.checkin_enabled AND e.visibility<>'private' AND e.eligibility_config='{}'::jsonb AND
   e.status IN ('published','registration_open','registration_closed') AND
   clock_timestamp()>=COALESCE(e.checkin_opens_at,e.starts_at) AND
   COALESCE(clock_timestamp()<COALESCE(e.checkin_closes_at,e.ends_at),false) AND
   (e.ends_at IS NULL OR e.ends_at>clock_timestamp()) AS accepting
  FROM authority a JOIN uss.event_crew_assignments x ON x.account_id=a.id
  JOIN uss.events e ON e.id=x.event_id
  WHERE x.revoked_at IS NULL AND x.expires_at>clock_timestamp() AND e.archived_at IS NULL`;
const projection = `e.id,e.title,e.starts_at AS "startsAt",e.timezone,e.opens AS "opensAt",
  e.closes AS "closesAt",e.accepting AS "checkInOpen"`;

export async function crewRuns(actor: string, cursor?: string): Promise<CrewResult<{ items: CrewRun[]; nextCursor: string | null }>> {
  const [result] = await query<{ authorized: boolean; cursorValid: boolean; items: CrewRun[] }>(`
    WITH authority AS MATERIALIZED (${authority}),
    runs AS MATERIALIZED (${assignedRuns}),
    anchor AS (SELECT starts_at,id FROM runs WHERE id=$2),
    page AS (SELECT ${projection} FROM runs e
      WHERE $2::uuid IS NULL OR (e.starts_at,e.id)>(SELECT starts_at,id FROM anchor)
      ORDER BY e.starts_at,e.id LIMIT $3)
    SELECT EXISTS(SELECT 1 FROM authority) AS authorized,
      ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM anchor)) AS "cursorValid",
      COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."startsAt",p.id) FROM page p),'[]'::jsonb) AS items`,
    [actor, cursor ?? null, pageSize + 1]);
  if (!result.authorized) return { ok: false, code: "FORBIDDEN" };
  if (!result.cursorValid) return { ok: false, code: "EVENT_VALIDATION_ERROR" };
  const items = result.items.slice(0, pageSize);
  return { ok: true, data: { items, nextCursor: result.items.length > pageSize ? items.at(-1)?.id ?? null : null } };
}

export async function crewRun(actor: string, eventId: string): Promise<CrewResult<CrewRun>> {
  const [run] = await query<CrewRun>(`WITH authority AS MATERIALIZED (${authority}),
    runs AS MATERIALIZED (${assignedRuns}) SELECT ${projection} FROM runs e WHERE e.id=$2`, [actor, eventId]);
  return run ? { ok: true, data: run } : { ok: false, code: "FORBIDDEN" };
}

type CrewMatch = Omit<CrewParticipant, "photo"> & { avatar: PrivateAvatarRecord | null };
type CrewScan = { barcode?: string; memberNumber?: string };
type CrewOperation = { kind: "lookup" | "status" } | { kind: "confirm"; registrationId: string };

export async function findCrewParticipant(actor: string, eventId: string, input: CrewScan, operation: CrewOperation): Promise<CrewResult<CrewMatch>> {
  const sql = getSql();
  const { max, seconds } = scanLimitConfig();
  const results = await sql.transaction([
    sql.query("SELECT set_config('lock_timeout','15s',true)"),
    sql.query(`WITH authority AS MATERIALIZED (${authority}), runs AS MATERIALIZED (${assignedRuns})
      SELECT a.id FROM uss.accounts a WHERE a.id IN (SELECT $1::uuid UNION
        SELECT target.id FROM runs e JOIN uss.event_registrations r ON r.event_id=e.id
        JOIN uss.accounts target ON target.id=r.account_id
        WHERE e.id=$2 AND (target.barcode_value=$3::text OR target.member_number=$4::bigint))
      ORDER BY a.id FOR SHARE`, [actor,eventId,input.barcode ?? null,input.memberNumber ?? null]),
    sql.query(`SELECT ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
      WHERE ar.account_id=$1 FOR SHARE OF ar,r`, [actor]),
    sql.query(`WITH authority AS MATERIALIZED (${authority}), runs AS MATERIALIZED (${assignedRuns})
      SELECT e.id FROM uss.events e JOIN runs r ON r.id=e.id WHERE e.id=$2
      ${operation.kind === "confirm" ? "FOR UPDATE OF e" : "FOR SHARE OF e"}`, [actor,eventId]),
    sql.query(`WITH authority AS MATERIALIZED (${authority}),
      event AS MATERIALIZED (SELECT * FROM (${assignedRuns}) runs WHERE id=$2),
      ${scanRate("$1", "$2", "$5", "$6")},
      match AS MATERIALIZED (
        SELECT a.id, a.display_name, a.member_number, r.id AS registration_id,
          r.status AS registration_status, r.cancelled_at, CASE WHEN c.voided_at IS NULL THEN c.checked_in_at END AS checked_in_at,
          c.voided_at IS NOT NULL AS corrected, e.accepting,
          a.status='active' AND a.email_verified_at IS NOT NULL AND
            CASE WHEN p.id IS NULL THEN cardinality(uss.member_profile_missing(a.id))=0
              ELSE p.status='active' AND p.format_version=1
                AND (p.expires_at IS NULL OR p.expires_at>clock_timestamp())
            END AS eligible
        FROM event e JOIN uss.event_registrations r ON r.event_id=e.id
        JOIN uss.accounts a ON a.id=r.account_id
        LEFT JOIN uss.event_passes p ON p.registration_id=r.id AND p.event_id=e.id
        CROSS JOIN scan_rate s
        LEFT JOIN uss.check_ins c ON c.registration_id=r.id AND c.event_id=e.id
        WHERE (e.accepting OR $7='status') AND s.attempts<=$5
          AND (a.barcode_value=$3::text OR a.member_number=$4::bigint)
          AND ($8::uuid IS NULL OR r.id=$8)
      ), decision AS MATERIALIZED (
        SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM event) THEN 'FORBIDDEN'
          WHEN EXISTS(SELECT 1 FROM scan_rate WHERE attempts>$5) THEN 'CHECK_IN_RATE_LIMITED'
          WHEN $7<>'status' AND NOT EXISTS(SELECT 1 FROM event WHERE accepting) THEN 'CHECK_IN_CLOSED'
          WHEN NOT EXISTS(SELECT 1 FROM match) THEN 'NOT_REGISTERED_FOR_EVENT'
          WHEN $7='confirm' AND EXISTS(SELECT 1 FROM match WHERE corrected) THEN 'ATTENDANCE_CORRECTED'
          WHEN $7='confirm' AND EXISTS(SELECT 1 FROM match WHERE checked_in_at IS NULL AND
            (registration_status<>'confirmed' OR cancelled_at IS NOT NULL)) THEN 'REGISTRATION_NOT_CONFIRMED'
          WHEN $7='confirm' AND EXISTS(SELECT 1 FROM match WHERE checked_in_at IS NULL AND NOT eligible) THEN 'ACCOUNT_INELIGIBLE'
          ELSE 'OK' END AS code
      ), recorded AS (
        INSERT INTO uss.check_ins(event_id,registration_id,checked_in_by,checked_in_at,crew_credential)
        SELECT $2,x.registration_id,$1,clock_timestamp(),CASE WHEN $3::text IS NULL THEN 'uss_id' ELSE 'member_card' END
        FROM match x,decision d WHERE d.code='OK' AND $7='confirm' AND x.checked_in_at IS NULL
        RETURNING id,registration_id,checked_in_at,crew_credential
      ), attendance_audit AS (
        INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT $1,'check_in.created','check_in',c.id,jsonb_build_object(
          'eventId',$2::uuid,'registrationId',c.registration_id,'credential',c.crew_credential)
        FROM recorded c RETURNING id
      ), audit AS (
        INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT $1,CASE $7 WHEN 'lookup' THEN 'event_crew.participant_lookup'
          WHEN 'status' THEN 'check_in.status_checked' ELSE 'event_crew.confirmation_attempt' END,
          'event',e.id,jsonb_build_object('outcome',d.code)
        FROM event e,decision d WHERE d.code<>'CHECK_IN_RATE_LIMITED' RETURNING id
      )
      SELECT d.code,${rateSeconds("$6")} AS "retryAfterSeconds",
        (SELECT jsonb_build_object('registrationId',x.registration_id,
         'name',COALESCE(NULLIF(trim(x.display_name),''),uss.format_member_number(x.member_number)),
         'memberId',uss.format_member_number(x.member_number),'registrationStatus',x.registration_status,
         'checkedInAt',COALESCE((SELECT checked_in_at FROM recorded),x.checked_in_at),
         'eligible',x.accepting AND x.eligible AND x.registration_status='confirmed' AND x.cancelled_at IS NULL AND NOT x.corrected,
         'corrected',x.corrected,
         'avatar',(SELECT ${avatarSql} FROM uss.member_profiles mp JOIN uss.media_assets m ON m.id=mp.avatar_media_id
           WHERE $7='lookup' AND x.eligible AND x.registration_status='confirmed' AND x.cancelled_at IS NULL AND mp.account_id=x.id AND mp.avatar_status='approved'
            AND m.uploaded_by=x.id AND m.status='active' AND m.visibility='private' AND m.purpose='member_avatar'))
         FROM match x WHERE d.code='OK') AS participant FROM decision d`,
      [actor,eventId,input.barcode ?? null,input.memberNumber ?? null,max,seconds,operation.kind,
        operation.kind === "confirm" ? operation.registrationId : null]),
  ], { isolationLevel: "ReadCommitted" });
  const [row] = results[4] as { code: string; retryAfterSeconds: number; participant: CrewMatch | null }[];
  if (row.participant) return { ok: true, data: row.participant };
  return row.code === "CHECK_IN_RATE_LIMITED"
    ? { ok: false, code: row.code, retryAfterSeconds: row.retryAfterSeconds }
    : { ok: false, code: row.code };
}
