import 'server-only';
import {resolveManagedPassWithEffect,checkInMemberWithEffect} from '@/lib/passes/pass-service';
import {requirePermission} from '@/lib/authz/guards';
import {LEGACY_PASS_PREFIX, memberScan, resolution} from '@/lib/passes/pass-validation';
import {PassError} from '@/lib/passes/pass-errors';
import {AccountError} from '@/lib/auth/errors';
import {AuthorizationError} from '@/lib/authz/errors';
import {CheckInConfigError} from './check-in-config';
import {signedAvatar} from "@/lib/member/avatar-storage";
import {attendanceEffect, readAttendanceStatus} from './check-in-repository';
import type {AttendanceStatusResult,CheckInCode,ScanEffect,ScanResult} from './check-in-types';
import {logEvent} from '@/lib/observability/logger';
import {walkInOffered} from './walk-in-repository';
const passCodes:Record<string,CheckInCode>={
 EVENT_PASS_VALIDATION_ERROR:'PASS_INVALID',EVENT_PASS_NOT_FOUND:'PASS_INVALID',EVENT_PASS_REVOKED:'PASS_REVOKED',EVENT_PASS_EXPIRED:'PASS_EXPIRED',EVENT_PASS_PROTOCOL_UNSUPPORTED:'PASS_INVALID',EVENT_PASS_NOT_ELIGIBLE:'ACCOUNT_INELIGIBLE',INSUFFICIENT_PERMISSION:'FORBIDDEN'
};
/**
 * Staff check-in for the selected run. Member Card barcode and USS ID are the normal credentials; an existing
 * Event Pass QR (USS-EVENT:1:...) still goes through the legacy resolver. "Not registered" carries a walk-in hint
 * (migration 033) so the scanner offers "Add as walk-in" only when the run allows it and has a free place.
 */
export async function checkInScan(value:unknown):Promise<ScanResult>{
 const raw=value&&typeof value==='object'?(value as {value?:unknown}).value:undefined;
 if(typeof raw==='string'&&raw.trim().toUpperCase().startsWith(LEGACY_PASS_PREFIX))return checkInEventPass(value);
 const result=await checkIn(()=>checkInMemberWithEffect(value,attendanceEffect));
 if(result.ok||result.code!=='NOT_REGISTERED_FOR_EVENT')return result;
 try{return {...result,walkInOffered:await walkInOffered(String((value as {eventId:unknown}).eventId))};}
 catch(cause){logEvent('error','scanner.failure',{stage:'walk_in_offer',cause});return result;}
}
export async function checkInEventPass(value:unknown):Promise<ScanResult>{
 return checkIn(async()=>({...(await resolveManagedPassWithEffect(value,attendanceEffect)),malformed:false}));
}
export async function checkInStatus(value:unknown):Promise<AttendanceStatusResult> {
 try {
  const {account} = await requirePermission('events.manage');
  const raw = value && typeof value === 'object' ? (value as {value?:unknown}).value : undefined;
  const lookup = typeof raw === 'string' && raw.trim().toUpperCase().startsWith(LEGACY_PASS_PREFIX)
   ? resolution(value) : memberScan(value);
  const status = await readAttendanceStatus({...lookup, actorId:account.id});
  return 'malformed' in lookup && lookup.malformed && !status.ok && status.code === 'MEMBER_NOT_FOUND'
   ? {ok:false,code:'MEMBER_BARCODE_INVALID'} : status;
 } catch (error) {
  return scannerFailure(error, 'attendance_status');
 }
}

/** Completes an admitted walk-in. The protected admission transaction already spent the scanner quota. */
export async function completeAdmittedWalkIn(value:unknown):Promise<ScanResult> {
 return checkIn(() => checkInMemberWithEffect(value, () => attendanceEffect(false)));
}

async function checkIn(run:()=>Promise<{effect:ScanEffect|null;malformed:boolean}>):Promise<ScanResult>{
 try {
  const r=await run(),e=r.effect;
  if(e?.code==='CHECK_IN_RATE_LIMITED')return {ok:false,code:e.code,retryAfterSeconds:e.retryAfterSeconds};
  if(!e){logEvent('error','scanner.failure',{stage:'attendance_effect',code:'NO_EFFECT'});return {ok:false,code:'SERVER_ERROR'};}
  if ((e.code === 'CHECK_IN_SUCCESS' || e.code === 'ALREADY_CHECKED_IN') && e.data) {
   const { avatar, ...data } = e.data;
   const photo = await signedAvatar(avatar ?? null);
   return { ok: true, code: e.code, data: { ...data, member: { ...data.member, photo } } };
  }
  if(r.malformed&&e.code==='MEMBER_NOT_FOUND')return {ok:false,code:'MEMBER_BARCODE_INVALID'};
  return {ok:false,code:e.code};
 } catch (error) {
  return scannerFailure(error, 'check_in');
 }
}

function scannerFailure(e: unknown, stage: 'check_in' | 'attendance_status'): {ok:false;code:CheckInCode} {
  if(e instanceof CheckInConfigError)return {ok:false,code:'CHECK_IN_NOT_CONFIGURED'};
  if(e instanceof PassError)return {ok:false,code:passCodes[e.code]??'SERVER_ERROR'};
  if(e instanceof AccountError){
   const codes:Record<string,CheckInCode>={UNAUTHENTICATED:'UNAUTHENTICATED',EMAIL_NOT_VERIFIED:'EMAIL_NOT_VERIFIED',ACCOUNT_SUSPENDED:'ACCOUNT_SUSPENDED',ACCOUNT_DEACTIVATED:'ACCOUNT_DEACTIVATED'};
   return {ok:false,code:codes[e.code]??'SERVER_ERROR'};
  }
  if(e instanceof AuthorizationError)return {ok:false,code:e.code==='INSUFFICIENT_PERMISSION'?'FORBIDDEN':'SERVER_ERROR'};
  // D5.3: unexpected scanner failure; sanitized cause only (never the scanned token or member data).
  logEvent('error','scanner.failure',{stage,cause:e});
  return {ok:false,code:'SERVER_ERROR'};
}
