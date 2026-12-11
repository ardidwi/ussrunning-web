import 'server-only';
import {requirePermission} from '@/lib/authz/guards';
import {rolesForPermission} from '@/lib/authz/permissions';
import {memberScan} from '@/lib/passes/pass-validation';
import {passSigningAvailable} from '@/lib/passes/pass-token';
import {memberScanTarget} from '@/lib/passes/pass-repository';
import {PassError} from '@/lib/passes/pass-errors';
import {AccountError} from '@/lib/auth/errors';
import {AuthorizationError} from '@/lib/authz/errors';
import {logEvent} from '@/lib/observability/logger';
import {createWalkInRegistration} from './walk-in-repository';
import {completeAdmittedWalkIn} from './check-in-service';
import {CheckInConfigError} from './check-in-config';
import type {CheckInCode,ScanResult} from './check-in-types';

/**
 * "Add as walk-in" at the scanner (migration 033). Staff scanned a Member Card / USS ID and got "Not registered for
 * this run"; they confirm and send the same value again. The server resolves the member itself, creates one confirmed
 * walk-in registration only if the run allows walk-ins and has a free place, then checks the member in through the
 * normal locked Member Card path (pass + attendance + audit). A known registration commit survives a failed
 * check-in. Staff reconcile attendance before retry, and the existing registration continues to occupy its place.
 */
export async function addWalkIn(value:unknown):Promise<ScanResult>{
 try{
  const actor=(await requirePermission('events.manage')).account;
  const v=memberScan(value);
  const target=v.malformed ? null : await memberScanTarget(v.eventId,v);
  const admission=await createWalkInRegistration({
   actorId:actor.id,roles:rolesForPermission('events.manage'),eventId:v.eventId,
   accountId:target?.accountId??null,signingReady:passSigningAvailable(),
  });
  if(admission.code==='CHECK_IN_RATE_LIMITED')
   return {ok:false,code:admission.code,retryAfterSeconds:admission.retryAfterSeconds??undefined};
  if(admission.code==='MEMBER_NOT_FOUND'&&v.malformed)return {ok:false,code:'MEMBER_BARCODE_INVALID'};
  if(admission.code!=='OK'&&admission.code!=='ALREADY_REGISTERED')return {ok:false,code:admission.code};

  const result=await completeAdmittedWalkIn(value);
  return admission.code==='OK'&&!result.ok ? {...result,walkInSaved:true} : result;
 }catch(e){
  if(e instanceof CheckInConfigError)return {ok:false,code:'CHECK_IN_NOT_CONFIGURED'};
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
