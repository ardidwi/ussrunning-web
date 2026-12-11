import "server-only";
import { getSql } from "@/lib/db";
import { rolesForPermission } from "@/lib/authz/permissions";
import { avatarSql, type PrivateAvatarRecord } from "@/lib/member/identity-repository";
import type { AccountStatus } from "@/lib/db/types";

/**
 * Admin member dossier (users.manage only). Read paths only: no schema change and no new data. Authority is
 * re-checked inside the same database transaction (active, verified, holding a users.manage role), so a stale
 * session or a role removed mid-request cannot read.
 */
const authority = `SELECT a.id FROM uss.accounts a
  WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
    WHERE ar.account_id=a.id AND r.code=ANY($2::text[]))`;

/** Contact reveals per admin per 10 minutes: enough for casework, too few for bulk scraping. */
export const CONTACT_REVEALS_PER_10_MIN = 20;
export const DOSSIER_EVENT_LIMIT = 50;

export type DossierEventRow = {
  eventTitle: string; eventSlug: string; startsAt: string; status: string;
  registeredAt: string; checkedInAt: string | null;
};
export type DossierRow = {
  code: "OK" | "INSUFFICIENT_PERMISSION" | "USER_NOT_FOUND";
  data: null | {
    id: string; memberId: string; status: AccountStatus; displayName: string | null; createdAt: string;
    fullName: string | null; city: string | null; jerseySize: string | null; instagram: string | null;
    hasPhone: boolean; hasEmergencyContact: boolean;
    photo: PrivateAvatarRecord | null;
    avatarStatus: string | null; avatarReviewedAt: string | null; avatarRejectionReason: string | null;
    events: DossierEventRow[];
  };
};
export type ContactRow = {
  code: "OK" | "INSUFFICIENT_PERMISSION" | "USER_NOT_FOUND" | "CONTACT_REVEAL_RATE_LIMITED";
  data: null | { phone: string | null; emergencyContactName: string | null; emergencyContactPhone: string | null };
};

async function run<T>(actor: string, statement: string, params: unknown[]): Promise<T> {
  const sql = getSql();
  const results = await sql.transaction([
    sql.query("SELECT set_config('lock_timeout','15s',true)"),
    sql.query(`SELECT ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
      WHERE ar.account_id=$1 FOR SHARE OF ar,r`, [actor]),
    sql.query(statement, [actor, rolesForPermission("users.manage"), ...params]),
  ], { isolationLevel: "ReadCommitted" });
  return (results[2] as T[])[0];
}

/** Profile, approved photo record, contact presence flags (never values), and the latest registrations/check-ins. */
export function readMemberDossier(actor: string, target: string) {
  return run<DossierRow>(actor, `
    WITH authority AS (${authority}),
    member AS MATERIALIZED (
      SELECT a.id, uss.format_member_number(a.member_number) AS member_id, a.status, a.display_name, a.created_at,
        p.full_name, p.city, p.jersey_size, p.instagram_handle,
        NULLIF(btrim(COALESCE(p.phone,'')),'') IS NOT NULL AS has_phone,
        (NULLIF(btrim(COALESCE(p.emergency_contact_name,'')),'') IS NOT NULL
          OR NULLIF(btrim(COALESCE(p.emergency_contact_phone,'')),'') IS NOT NULL) AS has_emergency,
        CASE WHEN m.id IS NOT NULL THEN ${avatarSql} END AS photo,
        p.avatar_status, p.avatar_reviewed_at::text AS avatar_reviewed_at, p.avatar_rejection_reason
      FROM uss.accounts a LEFT JOIN uss.member_profiles p ON p.account_id=a.id
      LEFT JOIN uss.media_assets m ON m.id=p.avatar_media_id AND p.avatar_status='approved'
        AND m.uploaded_by=a.id AND m.purpose='member_avatar' AND m.status='active'
      WHERE a.id=$3 AND EXISTS (SELECT 1 FROM authority)
    ),
    events AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('eventTitle',e.title,'eventSlug',e.slug,'startsAt',e.starts_at,
        'status',r.status,'registeredAt',r.registered_at,'checkedInAt',c.checked_in_at)
        ORDER BY e.starts_at DESC, r.id), '[]'::jsonb) AS items
      FROM (SELECT * FROM uss.event_registrations WHERE account_id=$3 AND EXISTS (SELECT 1 FROM member)
            ORDER BY registered_at DESC, id LIMIT ${DOSSIER_EVENT_LIMIT}) r
      JOIN uss.events e ON e.id=r.event_id
      LEFT JOIN uss.check_ins c ON c.registration_id=r.id AND c.event_id=r.event_id AND c.voided_at IS NULL
    )
    SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM authority) THEN 'INSUFFICIENT_PERMISSION'
      WHEN NOT EXISTS (SELECT 1 FROM member) THEN 'USER_NOT_FOUND' ELSE 'OK' END AS code,
      (SELECT jsonb_build_object('id',id,'memberId',member_id,'status',status,'displayName',display_name,'createdAt',created_at,
        'fullName',full_name,'city',city,'jerseySize',jersey_size,'instagram',instagram_handle,
        'hasPhone',has_phone,'hasEmergencyContact',has_emergency,'photo',photo,'avatarStatus',avatar_status,'avatarReviewedAt',avatar_reviewed_at,'avatarRejectionReason',avatar_rejection_reason,'events',(SELECT items FROM events))
       FROM member) AS data`, [target]);
}

/**
 * Returns phone and emergency contact only after writing an audit row (who, which member, when, which fields)
 * in the same statement: no audit row, no values. Values never enter the audit row or any log.
 */
export function revealMemberContact(actor: string, target: string, requestId: string | null, networkDigest: string | null) {
  return run<ContactRow>(actor, `
    WITH authority AS (${authority}),
    quota AS MATERIALIZED (
      SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM authority) THEN 'INSUFFICIENT_PERMISSION'
        WHEN (SELECT count(*) FROM uss.audit_logs WHERE actor_account_id=$1 AND action='member.contact.revealed'
          AND created_at>statement_timestamp()-interval '10 minutes'
          AND created_at>clock_timestamp()-interval '10 minutes')>=${CONTACT_REVEALS_PER_10_MIN} THEN 'CONTACT_REVEAL_RATE_LIMITED'
        WHEN NOT EXISTS (SELECT 1 FROM uss.accounts WHERE id=$3) THEN 'USER_NOT_FOUND'
        ELSE 'OK' END AS code
    ),
    found AS MATERIALIZED (
      SELECT a.id, NULLIF(btrim(COALESCE(p.phone,'')),'') AS phone,
        NULLIF(btrim(COALESCE(p.emergency_contact_name,'')),'') AS emergency_name,
        NULLIF(btrim(COALESCE(p.emergency_contact_phone,'')),'') AS emergency_phone
      FROM uss.accounts a LEFT JOIN uss.member_profiles p ON p.account_id=a.id
      WHERE a.id=$3 AND (SELECT code FROM quota)='OK'
    ),
    audit AS (
      INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary,request_id,ip_hash)
      SELECT $1,'member.contact.revealed','member_profile',found.id,
        jsonb_build_object('fields',to_jsonb(array_remove(ARRAY[
          CASE WHEN found.phone IS NOT NULL THEN 'phone' END,
          CASE WHEN found.emergency_name IS NOT NULL THEN 'emergencyContactName' END,
          CASE WHEN found.emergency_phone IS NOT NULL THEN 'emergencyContactPhone' END], NULL))),
        $4, $5
      FROM found RETURNING id
    )
    SELECT (SELECT code FROM quota) AS code,
      CASE WHEN EXISTS (SELECT 1 FROM audit) THEN
        (SELECT jsonb_build_object('phone',phone,'emergencyContactName',emergency_name,'emergencyContactPhone',emergency_phone) FROM found)
      END AS data`, [target, requestId, networkDigest]);
}
