import "server-only";
import { PassError } from './pass-errors';
import { validateToken } from './pass-token';
import { parseMemberIdInput } from '@/lib/member/member-id-contract';
function invalid(): never { throw new PassError('EVENT_PASS_VALIDATION_ERROR'); }
function object(value:unknown,allowed:readonly string[]):Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.getPrototypeOf(value)!==Object.prototype) invalid();
  try { if (Buffer.byteLength(JSON.stringify(value))>1024) invalid(); } catch { invalid(); }
  if(Object.keys(value).some(k=>!allowed.includes(k))) invalid();
  return value as Record<string,unknown>;
}
function uuid(value:unknown):string {
  if(typeof value!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) invalid();
  return value.toLowerCase();
}
export function reference(value:unknown) { const v=object(value,['eventId','registrationId']);return {eventId:uuid(v.eventId),registrationId:uuid(v.registrationId)}; }
export function revocation(value:unknown) { const v=object(value,['eventId','registrationId','passId']);return {eventId:uuid(v.eventId),registrationId:uuid(v.registrationId),passId:uuid(v.passId)}; }
/** Legacy Event Pass credential prefix; anything else on the scanner is a Member Card, a USS ID or invalid. */
export const LEGACY_PASS_PREFIX = 'USS-EVENT:';
export type MemberScanInput = { eventId:string; barcode?:string; memberNumber?:string; malformed:boolean };
/** Staff check-in input: the scanned or typed value plus the selected run. No identity is accepted from the browser. */
export function memberScan(value:unknown):MemberScanInput {
  const v=object(value,['eventId','value']),eventId=uuid(v.eventId);
  if(typeof v.value!=='string' || v.value.length>200) invalid();
  const text=v.value.trim(),upper=text.toUpperCase();
  if(/^USS-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(upper)) return {eventId,barcode:upper,malformed:false};
  const memberNumber=parseMemberIdInput(text);
  return memberNumber ? {eventId,memberNumber,malformed:false} : {eventId,malformed:true};
}
export function resolution(value:unknown) { const v=object(value,['eventId','value']);return {eventId:uuid(v.eventId),hash:validateToken(v.value)}; }
