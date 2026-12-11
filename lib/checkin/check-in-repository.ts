import 'server-only';
import {getSql} from '@/lib/db';
import {rolesForPermission} from '@/lib/authz/permissions';
import {passSigningAvailable} from '@/lib/passes/pass-token';
import {PASS_BASE_PARAMS,type PassEffect} from '@/lib/passes/pass-repository';
import type {AttendanceStatusResult,ScanEffect} from './check-in-types';
import {avatarSql} from "@/lib/member/identity-repository";
import {scanLimitConfig} from './check-in-config';
export function scanRate(actor: string, event: string, max: string, secs: string, countAttempt = true) {
 return `scan_rate AS (INSERT INTO uss.check_in_scan_limits(actor_account_id,event_id,attempts)
 SELECT ${actor},${event},1 FROM authority,event WHERE ${countAttempt ? 'true' : 'false'}
 ON CONFLICT(actor_account_id,event_id) DO UPDATE SET
 attempts=CASE WHEN check_in_scan_limits.window_started_at+make_interval(secs=>${secs}::int)<=clock_timestamp() THEN 1 ELSE LEAST(check_in_scan_limits.attempts+1,${max}::int+1) END,
 window_started_at=CASE WHEN check_in_scan_limits.window_started_at+make_interval(secs=>${secs}::int)<=clock_timestamp() THEN clock_timestamp() ELSE check_in_scan_limits.window_started_at END
 RETURNING *)`;
}

export function rateSeconds(secs: string) {
 return `COALESCE((SELECT GREATEST(1,ceil(extract(epoch FROM window_started_at+make_interval(secs=>${secs}::int)-clock_timestamp())))::int FROM scan_rate),0)`;
}

/**
 * Composed into BE-09's final post-lock statement. Every value remains parameterized.
 * gateCtes (rate accounting + scan decision) run before any pass insert; the pass repository issues a missing
 * pass in member mode only when the scan decision is CHECK_IN_SUCCESS (issueGate).
 */
export function attendanceEffect(countAttempt = true):PassEffect<ScanEffect>{
 const config=scanLimitConfig(),max=`$${PASS_BASE_PARAMS+1}`,secs=`$${PASS_BASE_PARAMS+2}`;
 return {params:[config.max,config.seconds],issueGate:`EXISTS(SELECT 1 FROM scan_decision WHERE code='CHECK_IN_SUCCESS')`,gateCtes:`
 ${scanRate('$1','$4',max,secs,countAttempt)},
 scan_decision AS MATERIALIZED(SELECT CASE
 WHEN EXISTS(SELECT 1 FROM scan_rate WHERE attempts>${max}) THEN 'CHECK_IN_RATE_LIMITED'
 WHEN d.code='INSUFFICIENT_PERMISSION' THEN 'FORBIDDEN'
 WHEN d.code='EVENT_PASS_NOT_FOUND' AND EXISTS(SELECT 1 FROM uss.event_passes WHERE token_hash=$11 AND event_id<>$4) THEN 'WRONG_EVENT'
 WHEN $6='member' AND NOT EXISTS(SELECT 1 FROM registration) THEN CASE WHEN $13::uuid IS NULL THEN 'MEMBER_NOT_FOUND' ELSE 'NOT_REGISTERED_FOR_EVENT' END
 WHEN EXISTS(SELECT 1 FROM registration WHERE status='cancelled' OR cancelled_at IS NOT NULL) THEN 'REGISTRATION_CANCELLED'
 WHEN EXISTS(SELECT 1 FROM registration WHERE status<>'confirmed') THEN 'REGISTRATION_NOT_CONFIRMED'
 WHEN EXISTS(SELECT 1 FROM uss.accounts a JOIN registration r ON a.id=r.account_id WHERE a.status<>'active' OR a.email_verified_at IS NULL) THEN 'ACCOUNT_INELIGIBLE'
 WHEN d.code<>'OK' THEN CASE d.code WHEN 'EVENT_PASS_REVOKED' THEN 'PASS_REVOKED' WHEN 'EVENT_PASS_EXPIRED' THEN 'PASS_EXPIRED' WHEN 'EVENT_PASS_NOT_ELIGIBLE' THEN 'ACCOUNT_INELIGIBLE' WHEN 'PROFILE_INCOMPLETE' THEN 'PROFILE_INCOMPLETE' WHEN 'EVENT_PASS_NOT_CONFIGURED' THEN 'CHECK_IN_NOT_CONFIGURED' ELSE 'PASS_INVALID' END
 WHEN NOT (SELECT checkin_enabled FROM event) THEN 'CHECK_IN_DISABLED'
 WHEN (SELECT COALESCE(checkin_closes_at,ends_at) FROM event) IS NULL
 OR (SELECT COALESCE(checkin_closes_at,ends_at)<=COALESCE(checkin_opens_at,starts_at) FROM event) THEN 'CHECK_IN_WINDOW_UNCONFIGURED'
 WHEN clock_timestamp()<(SELECT COALESCE(checkin_opens_at,starts_at) FROM event) THEN 'CHECK_IN_NOT_OPEN'
 WHEN clock_timestamp()>=(SELECT COALESCE(checkin_closes_at,ends_at) FROM event) THEN 'CHECK_IN_CLOSED'
 WHEN EXISTS(SELECT 1 FROM uss.check_ins c JOIN registration r ON c.registration_id=r.id WHERE c.voided_at IS NOT NULL) THEN 'ATTENDANCE_CORRECTED'
 WHEN EXISTS(SELECT 1 FROM uss.check_ins c JOIN registration r ON c.registration_id=r.id) THEN 'ALREADY_CHECKED_IN'
 ELSE 'CHECK_IN_SUCCESS' END code FROM decision d)`,ctes:`
 attendance_insert AS (INSERT INTO uss.check_ins(registration_id,event_id,event_pass_id,checked_in_by,checked_in_at)
 SELECT r.id,$4,p.id,$1,clock_timestamp() FROM registration r,resolved p,scan_decision sd
 WHERE sd.code='CHECK_IN_SUCCESS' RETURNING *),
 attendance_audit AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
 SELECT $1,'check_in.created','check_in',c.id,jsonb_build_object('eventId',c.event_id,'registrationId',c.registration_id,'passId',c.event_pass_id)
 FROM attendance_insert c RETURNING id),
 attendance AS MATERIALIZED(SELECT * FROM attendance_insert UNION ALL
 SELECT c.* FROM uss.check_ins c JOIN registration r ON r.id=c.registration_id WHERE NOT EXISTS(SELECT 1 FROM attendance_insert))`,
 resultSql:`SELECT jsonb_build_object('code',sd.code,'retryAfterSeconds',${rateSeconds(secs)},
 'data',(SELECT jsonb_build_object('event',jsonb_build_object('id',e.id,'title',e.title,'timezone',e.timezone),
 'member',jsonb_build_object('memberId',a.member_id,'displayName',COALESCE(NULLIF(trim(a.display_name),''),a.member_id),
   'photoVerified',EXISTS(SELECT 1 FROM uss.member_profiles mp WHERE mp.account_id=a.id AND mp.avatar_status='approved' AND mp.avatar_reviewed_at IS NOT NULL)),
 'avatar',(SELECT ${avatarSql} FROM uss.member_profiles mp JOIN uss.media_assets m ON m.id=mp.avatar_media_id
   WHERE mp.account_id=a.id AND mp.avatar_status='approved' AND m.uploaded_by=a.id AND m.status='active'
     AND m.visibility='private' AND m.purpose='member_avatar'),
 'registration',jsonb_build_object('id',r.id,'status',r.status),
 'checkIn',jsonb_build_object('id',c.id,'passId',c.event_pass_id,'checkedInAt',to_char(c.checked_in_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'status','checked_in'))
 FROM attendance c JOIN registration r ON r.id=c.registration_id JOIN uss.accounts a ON a.id=r.account_id CROSS JOIN event e
 WHERE sd.code IN('CHECK_IN_SUCCESS','ALREADY_CHECKED_IN'))) FROM scan_decision sd`};
}

type StatusLookup = {
 actorId: string;
 eventId: string;
 barcode?: string;
 memberNumber?: string;
 hash?: string;
};

/**
 * Reconcile one credential against one event. Only rate accounting and a minimal audit row are written.
 * An event share lock waits for a check-in already holding the event lock before taking the attendance snapshot.
 */
export async function readAttendanceStatus(lookup: StatusLookup): Promise<AttendanceStatusResult> {
 const sql = getSql();
 const { actorId, eventId, barcode, memberNumber, hash } = lookup;
 const { max, seconds } = scanLimitConfig();
 const results = await sql.transaction([
  sql.query("SELECT set_config('lock_timeout','15s',true)"),
  sql.query('SELECT id FROM uss.accounts WHERE id=$1 FOR SHARE', [actorId]),
  sql.query('SELECT ar.account_id FROM uss.account_roles ar JOIN uss.roles role ON role.id=ar.role_id WHERE ar.account_id=$1 FOR SHARE OF ar,role', [actorId]),
  sql.query('SELECT id FROM uss.events WHERE id=$1 FOR SHARE', [eventId]),
  sql.query(`
   WITH authority AS MATERIALIZED (
    SELECT a.id FROM uss.accounts a
    JOIN uss.account_roles ar ON ar.account_id=a.id JOIN uss.roles role ON role.id=ar.role_id
    WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL AND role.code=ANY($2::text[])
    LIMIT 1
   ), event AS MATERIALIZED (
    SELECT e.*, e.checkin_enabled AND
      clock_timestamp()>=COALESCE(e.checkin_opens_at,e.starts_at) AND
      clock_timestamp()<COALESCE(e.checkin_closes_at,e.ends_at) AND
      e.status IN ('published','registration_open','registration_closed') AND e.archived_at IS NULL AND
      e.visibility<>'private' AND e.eligibility_config='{}'::jsonb AND
      (e.ends_at IS NULL OR e.ends_at>clock_timestamp()) AS accepting
    FROM uss.events e,authority WHERE e.id=$3
   ), ${scanRate('$1','$3','$7','$8')}, allowed AS MATERIALIZED (
    SELECT event.* FROM event,scan_rate WHERE attempts<=$7
   ), pass AS MATERIALIZED (
    SELECT p.* FROM uss.event_passes p JOIN allowed e ON e.id=p.event_id WHERE p.token_hash=$6
   ), target AS MATERIALIZED (
    SELECT a.id, a.status='active' AND a.email_verified_at IS NOT NULL AS active
    FROM uss.accounts a,allowed e
    WHERE a.barcode_value=$4::text OR a.member_number=$5::bigint OR a.id=(
      SELECT r.account_id FROM uss.event_registrations r JOIN pass p ON p.registration_id=r.id WHERE r.event_id=e.id
    )
   ), registration AS MATERIALIZED (
    SELECT r.* FROM uss.event_registrations r JOIN allowed e ON e.id=r.event_id JOIN target t ON t.id=r.account_id
   ), attendance AS MATERIALIZED (
    SELECT c.checked_in_at, c.voided_at IS NOT NULL AS corrected FROM uss.check_ins c JOIN registration r ON r.id=c.registration_id AND r.event_id=c.event_id
   ), decision AS MATERIALIZED (
    SELECT CASE
     WHEN NOT EXISTS(SELECT 1 FROM authority) THEN 'FORBIDDEN'
     WHEN NOT EXISTS(SELECT 1 FROM event) THEN 'EVENT_NOT_ELIGIBLE'
     WHEN NOT EXISTS(SELECT 1 FROM allowed) THEN 'CHECK_IN_RATE_LIMITED'
     WHEN NOT EXISTS(SELECT 1 FROM target) THEN CASE WHEN $6::text IS NOT NULL THEN 'PASS_INVALID' ELSE 'MEMBER_NOT_FOUND' END
     WHEN EXISTS(SELECT 1 FROM attendance WHERE corrected) THEN 'corrected'
     WHEN EXISTS(SELECT 1 FROM attendance) THEN 'checked_in'
     WHEN EXISTS(SELECT 1 FROM registration) THEN 'not_checked_in'
     ELSE 'not_registered'
    END AS code
   ), audit AS (
    INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
    SELECT $1,'check_in.status_checked','event',e.id,jsonb_build_object('outcome',d.code)
    FROM decision d,allowed e RETURNING id
   )
   SELECT CASE
    WHEN d.code='checked_in' THEN jsonb_build_object('ok',true,'eventId',$3::uuid,'attendance',
     jsonb_build_object('state',d.code,'checkedInAt',
      (SELECT to_char(checked_in_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') FROM attendance)))
    WHEN d.code='corrected' THEN jsonb_build_object('ok',true,'eventId',$3::uuid,'attendance',jsonb_build_object('state',d.code))
    WHEN d.code='not_checked_in' THEN jsonb_build_object('ok',true,'eventId',$3::uuid,'attendance',
     jsonb_build_object('state',d.code,'retryAllowed',EXISTS(
       SELECT 1 FROM allowed e,target t,registration r WHERE e.accepting AND t.active
       AND r.status='confirmed' AND r.cancelled_at IS NULL
       AND NOT EXISTS(SELECT 1 FROM uss.event_passes p WHERE p.registration_id=r.id AND p.event_id=e.id
        AND (p.status<>'active' OR p.format_version<>1 OR clock_timestamp()>=p.expires_at))
       AND (EXISTS(SELECT 1 FROM uss.event_passes p WHERE p.registration_id=r.id AND p.event_id=e.id)
        OR ($9::boolean AND cardinality(uss.member_profile_missing(t.id))=0))
     )))
    WHEN d.code='not_registered' THEN jsonb_build_object('ok',true,'eventId',$3::uuid,'attendance',
     jsonb_build_object('state',d.code,'walkInOffered',EXISTS(
       SELECT 1 FROM allowed e,target t WHERE e.accepting AND e.allow_walk_ins AND t.active AND $9::boolean
       AND cardinality(uss.member_profile_missing(t.id))=0 AND (e.capacity IS NULL OR (
        SELECT count(*) FROM uss.event_registrations r WHERE r.event_id=e.id AND
         (r.status='confirmed' OR EXISTS(SELECT 1 FROM uss.check_ins c WHERE c.registration_id=r.id AND c.voided_at IS NULL))
       )<e.capacity)
     )))
    WHEN d.code='CHECK_IN_RATE_LIMITED' THEN jsonb_build_object('ok',false,'code',d.code,'retryAfterSeconds',${rateSeconds('$8')})
    ELSE jsonb_build_object('ok',false,'code',d.code)
   END AS result FROM decision d`,
   [actorId, rolesForPermission('events.manage'), eventId, barcode ?? null, memberNumber ?? null, hash ?? null, max, seconds, passSigningAvailable()]),
 ], { isolationLevel: 'ReadCommitted' });
 return (results[4] as { result: AttendanceStatusResult }[])[0].result;
}
