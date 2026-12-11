import 'server-only';
import {getSql} from '@/lib/db';
import {scanLimitConfig} from './check-in-config';
import {rateSeconds,scanRate} from './check-in-repository';

export type WalkInCode =
 | 'OK' | 'FORBIDDEN' | 'MEMBER_NOT_FOUND' | 'WALK_INS_OFF' | 'EVENT_NOT_ELIGIBLE' | 'ALREADY_REGISTERED'
 | 'ACCOUNT_INELIGIBLE' | 'PROFILE_INCOMPLETE' | 'CHECK_IN_DISABLED' | 'CHECK_IN_WINDOW_UNCONFIGURED'
 | 'CHECK_IN_NOT_OPEN' | 'CHECK_IN_CLOSED' | 'EVENT_FULL' | 'CHECK_IN_RATE_LIMITED' | 'CHECK_IN_NOT_CONFIGURED';

/** Same event states the pass protocol accepts (pass-repository allowedEvents). */
const WALK_IN_EVENT_STATES=['published','registration_open','registration_closed'];

/**
 * Walk-in (migration 033): add a member who is at the check-in table but has no registration for this run.
 * One locked READ COMMITTED statement, same lock order as passTransaction (accounts by id, operator roles, event).
 * It re-checks everything server-side: operator permission, "Allow walk-ins" on the event, the open check-in window,
 * an active, verified member with a complete profile, no registration of any status, and a free place (confirmed
 * registrations plus anyone already checked in, the same occupancy rule as RSVP). Then it inserts one confirmed
 * registration with source 'walk_in' and an audit entry naming the staff member. No email (see 033), no pass and no
 * attendance here: the normal Member Card check-in does that next, through its own locked path.
 * The target account id comes only from the server-side Member Card / USS ID preflight, never from the browser.
 */
export async function createWalkInRegistration(v:{actorId:string;roles:string[];eventId:string;accountId:string|null;signingReady:boolean}) {
 const sql=getSql(), {max,seconds}=scanLimitConfig();
 const statement=`WITH authority AS MATERIALIZED (
 SELECT a.id FROM uss.accounts a WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM uss.account_roles ar JOIN uss.roles role ON role.id=ar.role_id WHERE ar.account_id=a.id AND role.code=ANY($2::text[]))),
 event AS MATERIALIZED(SELECT * FROM uss.events WHERE id=$3),
 ${scanRate('$1','$3','$6','$7')},
 target AS MATERIALIZED(SELECT * FROM uss.accounts WHERE id=$4::uuid),
 existing AS MATERIALIZED(SELECT r.id FROM uss.event_registrations r WHERE r.event_id=$3 AND r.account_id=$4::uuid FOR UPDATE),
 occupancy AS MATERIALIZED(SELECT count(*)::bigint n FROM uss.event_registrations r WHERE r.event_id=$3
  AND (r.status='confirmed' OR EXISTS(SELECT 1 FROM uss.check_ins c WHERE c.registration_id=r.id AND c.voided_at IS NULL))),
 decision AS MATERIALIZED(SELECT CASE
 WHEN NOT EXISTS(SELECT 1 FROM authority) THEN 'FORBIDDEN'
 WHEN EXISTS(SELECT 1 FROM scan_rate WHERE attempts>$6) THEN 'CHECK_IN_RATE_LIMITED'
 WHEN NOT EXISTS(SELECT 1 FROM target) THEN 'MEMBER_NOT_FOUND'
 WHEN NOT EXISTS(SELECT 1 FROM event WHERE allow_walk_ins) THEN 'WALK_INS_OFF'
 WHEN NOT EXISTS(SELECT 1 FROM event WHERE status=ANY($5::text[]) AND archived_at IS NULL AND visibility<>'private'
  AND eligibility_config='{}'::jsonb AND (ends_at IS NULL OR ends_at>clock_timestamp())) THEN 'EVENT_NOT_ELIGIBLE'
 WHEN EXISTS(SELECT 1 FROM existing) THEN 'ALREADY_REGISTERED'
 WHEN NOT EXISTS(SELECT 1 FROM target WHERE status='active' AND email_verified_at IS NOT NULL) THEN 'ACCOUNT_INELIGIBLE'
 WHEN cardinality(uss.member_profile_missing($4::uuid))>0 THEN 'PROFILE_INCOMPLETE'
 WHEN NOT (SELECT checkin_enabled FROM event) THEN 'CHECK_IN_DISABLED'
 WHEN (SELECT COALESCE(checkin_closes_at,ends_at) FROM event) IS NULL
  OR (SELECT COALESCE(checkin_closes_at,ends_at)<=COALESCE(checkin_opens_at,starts_at) FROM event) THEN 'CHECK_IN_WINDOW_UNCONFIGURED'
 WHEN clock_timestamp()<(SELECT COALESCE(checkin_opens_at,starts_at) FROM event) THEN 'CHECK_IN_NOT_OPEN'
 WHEN clock_timestamp()>=(SELECT COALESCE(checkin_closes_at,ends_at) FROM event) THEN 'CHECK_IN_CLOSED'
 WHEN (SELECT capacity FROM event) IS NOT NULL AND (SELECT n FROM occupancy)>=(SELECT capacity FROM event) THEN 'EVENT_FULL'
 WHEN NOT $8::boolean THEN 'CHECK_IN_NOT_CONFIGURED'
 ELSE 'OK' END code),
 inserted AS (INSERT INTO uss.event_registrations(event_id,account_id,status,source)
  SELECT $3,$4::uuid,'confirmed','walk_in' FROM decision WHERE code='OK' RETURNING id),
 audit AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
  SELECT $1,'registration.walk_in_added','event_registration',i.id,jsonb_build_object('eventId',$3::uuid,'source','walk_in')
  FROM inserted i RETURNING id)
 SELECT d.code,CASE WHEN d.code='CHECK_IN_RATE_LIMITED' THEN ${rateSeconds('$7')} END AS "retryAfterSeconds" FROM decision d`;
 const results=await sql.transaction([
  sql.query("SELECT set_config('lock_timeout','15s',true)"),
  sql.query('SELECT a.id FROM uss.accounts a WHERE a.id IN ($1::uuid,$2::uuid) ORDER BY a.id FOR UPDATE',[v.actorId,v.accountId]),
  sql.query('SELECT ar.account_id FROM uss.account_roles ar JOIN uss.roles role ON role.id=ar.role_id WHERE ar.account_id=$1 FOR SHARE OF ar,role',[v.actorId]),
  // The event row lock serializes walk-ins and RSVPs for this run, so two staff cannot both take the last place.
  sql.query('SELECT id FROM uss.events WHERE id=$1 FOR UPDATE',[v.eventId]),
  sql.query(statement,[v.actorId,v.roles,v.eventId,v.accountId,WALK_IN_EVENT_STATES,max,seconds,v.signingReady]),
 ],{isolationLevel:'ReadCommitted'});
 return (results[4] as {code:WalkInCode;retryAfterSeconds:number|null}[])[0];
}

/**
 * Read-only hint for the scanner after "Not registered for this run": should it offer "Add as walk-in"?
 * True only when the run allows walk-ins, check-in is on and a place is free right now. Not authorization:
 * createWalkInRegistration re-checks all of it under lock.
 */
export async function walkInOffered(eventId:string):Promise<boolean>{
 const sql=getSql(),[rows]=await sql.transaction([sql.query(`SELECT e.allow_walk_ins AND e.checkin_enabled AND (e.capacity IS NULL OR
  (SELECT count(*) FROM uss.event_registrations r WHERE r.event_id=e.id AND (r.status='confirmed' OR EXISTS(SELECT 1 FROM uss.check_ins c WHERE c.registration_id=r.id AND c.voided_at IS NULL)))<e.capacity) AS offered
  FROM uss.events e WHERE e.id=$1`,[eventId])],{isolationLevel:'ReadCommitted'});
 return (rows as {offered:boolean}[])[0]?.offered===true;
}
