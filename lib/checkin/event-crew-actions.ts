"use server";

import { requirePermission } from "@/lib/authz/guards";
import { AccountError } from "@/lib/auth/errors";
import { AuthorizationError } from "@/lib/authz/errors";
import { query } from "@/lib/db";
import { signedAvatar } from "@/lib/member/avatar-storage";
import { logEvent } from "@/lib/observability/logger";
import { PassError } from "@/lib/passes/pass-errors";
import { memberScan } from "@/lib/passes/pass-validation";
import { recordSecurityDenial } from "@/lib/security/security-audit";
import { CheckInConfigError } from "./check-in-config";
import { crewRun, crewRuns, findCrewParticipant } from "./event-crew-repository";
import type { CrewAttendance, CrewParticipant, CrewResult } from "./event-crew-types";
import { requireRecentSignIn } from "@/lib/authz/reauth";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validId(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function failure(error: unknown, operation: string): { ok: false; code: string } {
  if (error instanceof PassError) return { ok: false, code: "MEMBER_BARCODE_INVALID" };
  if (error instanceof CheckInConfigError) return { ok: false, code: "CHECK_IN_NOT_CONFIGURED" };
  if (error instanceof AccountError || error instanceof AuthorizationError) return { ok: false, code: error.code };
  logEvent("error","scanner.failure",{ stage: operation, cause: error });
  return { ok: false, code: "SERVER_ERROR" };
}

export async function listAssignedCheckInRuns(cursor?: string) {
  try {
    const { account } = await requirePermission("events.checkin");
    if (cursor !== undefined && !validId(cursor)) return { ok: false as const, code: "EVENT_VALIDATION_ERROR" };
    return await crewRuns(account.id,cursor);
  } catch (error) {
    return failure(error,"crew_run_list");
  }
}

export async function readAssignedCheckInRun(eventId: string) {
  try {
    const { account } = await requirePermission("events.checkin");
    if (!validId(eventId)) return { ok: false as const, code: "EVENT_VALIDATION_ERROR" };
    return await crewRun(account.id,eventId);
  } catch (error) {
    return failure(error,"crew_run");
  }
}

export async function lookupAssignedParticipant(value: unknown): Promise<CrewResult<CrewParticipant>> {
  try {
    const { account } = await requirePermission("events.checkin");
    const input = memberScan(value);
    const result = await findCrewParticipant(account.id,input.eventId,input,{kind:"lookup"});
    if (!result.ok) {
      if (result.code === "FORBIDDEN") {
        await recordSecurityDenial({ kind:"access_denied", status:403, scope:"crew:participant_lookup", code:"INSUFFICIENT_PERMISSION", actorId:account.id });
      }
      return result;
    }
    const { avatar, ...participant } = result.data;
    return { ok: true, data: { ...participant, photo: await signedAvatar(avatar) } };
  } catch (error) {
    return failure(error,"crew_participant");
  }
}

async function crewAttendance(value: unknown, operation: {kind:"status"} | {kind:"confirm";registrationId:string}): Promise<CrewResult<CrewAttendance>> {
  try {
    const { account } = await requirePermission("events.checkin");
    const input = memberScan(value);
    const result = await findCrewParticipant(account.id,input.eventId,input,operation);
    if (!result.ok) return result;
    return { ok:true, data:{ checkedInAt:result.data.checkedInAt, eligible:result.data.eligible, corrected:result.data.corrected } };
  } catch (error) {
    return failure(error,"crew_attendance");
  }
}

export async function confirmAssignedAttendance(value: unknown, registrationId: string) {
  if (!validId(registrationId)) return { ok:false as const, code:"EVENT_VALIDATION_ERROR" };
  return crewAttendance(value,{kind:"confirm",registrationId});
}

export async function readAssignedAttendance(value: unknown) {
  return crewAttendance(value,{kind:"status"});
}

export async function readEventCrewAssignment(accountId: string, eventId: string): Promise<CrewResult<{
  version: number; expiresAt: string | null; revokedAt: string | null; active: boolean;
}>> {
  try {
    const { account } = await requirePermission("roles.manage");
    if (!validId(accountId) || !validId(eventId)) return { ok:false, code:"CREW_ASSIGNMENT_INVALID" };
    const [result] = await query<{version:number;expiresAt:string|null;revokedAt:string|null;active:boolean}>(`
      SELECT COALESCE(x.version,0) AS version,x.expires_at AS "expiresAt",x.revoked_at AS "revokedAt",
        COALESCE(x.expires_at>clock_timestamp() AND x.revoked_at IS NULL,false) AS active
      FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id=a.id JOIN uss.roles role ON role.id=ar.role_id
      LEFT JOIN uss.event_crew_assignments x ON x.account_id=$2 AND x.event_id=$3
      WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL AND role.code='super_admin'`,
      [account.id,accountId,eventId]);
    return result ? { ok:true, data:result } : { ok:false, code:"FORBIDDEN" };
  } catch (error) {
    return failure(error,"crew_assignment_read");
  }
}

export async function saveEventCrewAssignment(input: unknown): Promise<CrewResult<{version:number}>> {
  try {
    const { account } = await requirePermission("roles.manage");
    await requireRecentSignIn();
    if (!input || typeof input !== "object" || Array.isArray(input)) return { ok:false, code:"CREW_ASSIGNMENT_INVALID" };
    const data = input as Record<string, unknown>;
    const { accountId, eventId, operation, version, expiresAt, reason } = data;
    if (Object.keys(data).some(key => !["accountId","eventId","operation","version","expiresAt","reason"].includes(key))
      || !validId(accountId) || !validId(eventId) || (operation !== "grant" && operation !== "revoke")
      || typeof version !== "number" || !Number.isSafeInteger(version) || version < 0 || version > 2147483646
      || typeof reason !== "string" || reason.length > 500 || reason.trim().length < 5
      || (operation === "grant" && (typeof expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(expiresAt) || !Number.isFinite(Date.parse(expiresAt))))
      || (operation === "revoke" && expiresAt !== null)) return { ok:false, code:"CREW_ASSIGNMENT_INVALID" };
    const [result] = await query<{code:string;assignment_version:number}>(
      "SELECT * FROM uss.manage_event_crew_assignment($1,$2,$3,$4,$5,$6,$7)",
      [account.id,accountId,eventId,operation,version,expiresAt,reason],
    );
    return result.code === "OK" ? {ok:true,data:{version:result.assignment_version}} : {ok:false,code:result.code};
  } catch (error) {
    return failure(error,"crew_assignment");
  }
}
