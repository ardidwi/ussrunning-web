import "server-only";
import { requireActiveAccount } from '@/lib/auth/guards';
import { requirePermission } from '@/lib/authz/guards';
import { AuthorizationError } from '@/lib/authz/errors';
import { PassError, passOperation } from './pass-errors';
import type { PassCode } from './pass-errors';
import type { EventPassDTO, PassResolution } from './pass-types';
import { reference, revocation, resolution, memberScan } from './pass-validation';
import { candidate, present } from './pass-token';
import type { PassEffect } from './pass-repository';
import { passTransaction, issueJobPass, memberScanTarget } from './pass-repository';
import { requireRecentSignIn } from "@/lib/authz/reauth";
async function actor(managed:boolean) { return managed ? (await requirePermission('events.manage')).account : await requireActiveAccount(); }
function check(code:string) {
 if(code==='INSUFFICIENT_PERMISSION') throw new AuthorizationError('INSUFFICIENT_PERMISSION');
 if(code!=='OK') throw new PassError(code as PassCode);
}
/**
 * Error precedence (AUDIT P2-2): eligibility codes from the locked SQL decision (PROFILE_INCOMPLETE,
 * EVENT_PASS_NOT_ELIGIBLE, REVOKED, ...) always win over signing-configuration errors. When no signing
 * candidate can be built, issuance still runs the same decision but can never insert (fail-closed), and the
 * configuration error is raised only for an eligible registration without an already-issued pass.
 */
async function card(value:unknown,managed:boolean,issue:boolean):Promise<EventPassDTO> {
 const a=await actor(managed);
 if(managed&&issue) await requireRecentSignIn();
 const v=reference(value);
 let signing:ReturnType<typeof candidate>|undefined,configError:PassError|undefined;
 if(issue){try{signing=candidate(v.eventId,v.registrationId);}catch(error){if(!(error instanceof PassError)) throw error;configError=error;}}
 const result=await passTransaction({actorId:a.id,managed,...v,mode:issue?'issue':'read',candidate:signing});
 check(result.code);if(!result.data) throw configError??new PassError('EVENT_PASS_UNAVAILABLE');
 return present(result.data);
}
export async function issueOwnPass(value:unknown) { return passOperation(()=>card(value,false,true)); }
export async function getOwnPass(value:unknown) { return passOperation(()=>card(value,false,false)); }
export async function issueManagedPass(value:unknown) { return passOperation(()=>card(value,true,true)); }
export async function getManagedPass(value:unknown) { return passOperation(()=>card(value,true,false)); }
export async function revokeManagedPass(value:unknown) {
 return passOperation(async()=>{
  const a=await actor(true);await requireRecentSignIn();
  const v=revocation(value),r=await passTransaction({actorId:a.id,managed:true,...v,mode:'revoke'});
  check(r.code);if(!r.data) throw new PassError('EVENT_PASS_UNAVAILABLE');
  return {id:r.data.id,registrationId:r.data.registrationId,eventId:r.data.eventId,status:'revoked' as const,revokedAt:r.data.revokedAt,reason:r.data.revokedReason};
 });
}
/**
 * Protected backend lookup only. This is NOT check-in authorization or an attendance write.
 * Product decision (AUDIT P2-2, owner may revisit): resolution deliberately does not apply the profile-completion
 * predicate, so a pass issued before a later photo rejection stays resolvable at staff check-in.
 */
export async function resolveManagedPass(value:unknown):Promise<PassResolution> {
 return passOperation(async()=>{
  const a=await actor(true),v=resolution(value),r=await passTransaction({actorId:a.id,managed:true,eventId:v.eventId,lookupHash:v.hash,mode:'resolve'});
  check(r.code);if(!r.resolution) throw new PassError('EVENT_PASS_NOT_FOUND');return r.resolution;
 });
}

/** Server-owned transaction composition: same protected resolver and lock order, no client SQL. */
export async function resolveManagedPassWithEffect<T>(value:unknown,effect:()=>PassEffect<T>) {
 const a=await actor(true),v=resolution(value);
 return passTransaction({actorId:a.id,managed:true,eventId:v.eventId,lookupHash:v.hash,mode:'resolve'},effect());
}

/**
 * Member Card / USS ID check-in (docs/investigations/scanner-member-card.md). Same permission, lock order and
 * locked SQL decision as the legacy resolver. The preflight only finds internal ids for the selected run; the
 * final statement re-checks them. A missing pass for an eligible confirmed registration is issued inside the same
 * statement, only when the effect's gate (rate limit, check-in window, not already checked in) allows it.
 * Malformed and unknown input still runs the metered statement so every attempt counts toward the scan quota.
 */
export async function checkInMemberWithEffect<T>(value:unknown,effect:()=>PassEffect<T>) {
 const a=await actor(true),v=memberScan(value);
 const target=v.malformed?null:await memberScanTarget(v.eventId,{barcode:v.barcode,memberNumber:v.memberNumber});
 let signing:ReturnType<typeof candidate>|undefined;
 if(target?.registrationId){try{signing=candidate(v.eventId,target.registrationId);}catch(error){if(!(error instanceof PassError)) throw error;}}
 const result=await passTransaction({actorId:a.id,managed:true,eventId:v.eventId,registrationId:target?.registrationId??undefined,
  memberAccountId:target?.accountId??null,mode:'member',candidate:signing},effect());
 return {...result,malformed:v.malformed};
}

/**
 * D4.1 automatic issuance for a confirmed registration, called only by the authenticated notification job.
 * Server-only and deliberately NOT exported through pass-actions ("use server"), so no browser can invoke it.
 * Idempotent: an existing pass (active, revoked or expired) is returned as-is and never replaced.
 */
export async function issuePassForConfirmedRegistration(eventId:string,registrationId:string){
 return passOperation(async()=>issueJobPass(registrationId,candidate(eventId,registrationId)));
}
