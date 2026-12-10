import 'server-only';
import {requirePermission} from '@/lib/authz/guards';
import {rolesForPermission} from '@/lib/authz/permissions';
import {memberScan} from '@/lib/passes/pass-validation';
import {memberScanTarget} from '@/lib/passes/pass-repository';
import {PassError} from '@/lib/passes/pass-errors';
import {AccountError} from '@/lib/auth/errors';
import {AuthorizationError} from '@/lib/authz/errors';
import {logEvent} from '@/lib/observability/logger';
import {createWalkInRegistration} from './walk-in-repository';
import {checkInScan} from './check-in-service';
import type {CheckInCode,ScanResult} from './check-in-types';

/**
 * "Add as walk-in" at the scanner (migration 033). Staff scanned a Member Card / USS ID and got "Not registered for
 * this run"; they confirm and send the same value again. The server resolves the member itself, creates one confirmed
 * walk-in registration only if the run allows walk-ins and has a free place, then checks the member in through the
 * normal locked Member Card path (pass + attendance + audit). Calling it twice is safe: the second call finds the
 * registration (ALREADY_REGISTERED) and the check-in returns ALREADY_CHECKED_IN with the original time.
 */
export async function addWalkIn(value:unknown):Promise<ScanResult>{
 try{
  const actor=(await requirePermission('events.manage')).account;
  const v=memberScan(value);
  if(v.malformed)return {ok:false,code:'MEMBER_BARCODE_INVALID'};
  const target=await memberScanTarget(v.eventId,{barcode:v.barcode,memberNumber:v.memberNumber});
  const created=await createWalkInRegistration({actorId:actor.id,roles:rolesForPermission('events.manage'),eventId:v.eventId,accountId:target?.accountId??null});
  if(created.code!=='OK'&&created.code!=='ALREADY_REGISTERED')return {ok:false,code:created.code as CheckInCode};
  // Registered now (by this call or a moment ago by another staff member): check in through the normal path.
  return checkInScan(value);
 }catch(e){
  if(e instanceof PassError)return {ok:false,code:'MEMBER_BARCODE_INVALID'};
  if(e instanceof AccountError){
   const codes:Record<string,CheckInCode>={UNAUTHENTICATED:'UNAUTHENTICATED',EMAIL_NOT_VERIFIED:'EMAIL_NOT_VERIFIED',ACCOUNT_SUSPENDED:'ACCOUNT_SUSPENDED',ACCOUNT_DEACTIVATED:'ACCOUNT_DEACTIVATED'};
   return {ok:false,code:codes[e.code]??'SERVER_ERROR'};
  }
  if(e instanceof AuthorizationError)return {ok:false,code:e.code==='INSUFFICIENT_PERMISSION'?'FORBIDDEN':'SERVER_ERROR'};
  logEvent('error','scanner.failure',{stage:'walk_in',cause:e});
  return {ok:false,code:'SERVER_ERROR'};
 }
}
