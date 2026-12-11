import type { AvatarDTO } from "@/lib/member/profile-types";
import type { PrivateAvatarRecord } from "@/lib/member/identity-repository";
export type ScannerDTO = {
 event:{id:string;title:string;timezone:string};
 member:{memberId:string;displayName:string;photo?:AvatarDTO|null;photoVerified?:boolean};
 registration:{id:string;status:'confirmed'};
 checkIn:{id:string;passId:string|null;checkedInAt:string;status:'checked_in'};
};
export type CheckInCode = 'CHECK_IN_SUCCESS'|'ALREADY_CHECKED_IN'|'ATTENDANCE_CORRECTED'|'PASS_INVALID'|'PASS_REVOKED'|'PASS_EXPIRED'|'WRONG_EVENT'|'REGISTRATION_CANCELLED'|'REGISTRATION_NOT_CONFIRMED'|'ACCOUNT_INELIGIBLE'|'CHECK_IN_NOT_OPEN'|'CHECK_IN_CLOSED'|'CHECK_IN_DISABLED'|'CHECK_IN_WINDOW_UNCONFIGURED'|'CHECK_IN_RATE_LIMITED'|'CHECK_IN_NOT_CONFIGURED'|'FORBIDDEN'|'CONFLICT'|'SERVER_ERROR'|'UNAUTHENTICATED'|'EMAIL_NOT_VERIFIED'|'ACCOUNT_SUSPENDED'|'ACCOUNT_DEACTIVATED'|'MEMBER_NOT_FOUND'|'MEMBER_BARCODE_INVALID'|'NOT_REGISTERED_FOR_EVENT'|'PROFILE_INCOMPLETE'|'WALK_INS_OFF'|'EVENT_FULL'|'ALREADY_REGISTERED'|'EVENT_NOT_ELIGIBLE';
export type ScanResult = {ok:true;code:'CHECK_IN_SUCCESS'|'ALREADY_CHECKED_IN';data:ScannerDTO}|{ok:false;code:CheckInCode;retryAfterSeconds?:number;walkInOffered?:boolean;walkInSaved?:true};
export type AttendanceStatus =
 | { state: 'checked_in'; checkedInAt: string }
 | { state: 'corrected' }
 | { state: 'not_checked_in'; retryAllowed: boolean }
 | { state: 'not_registered'; walkInOffered: boolean };
export type AttendanceStatusResult =
 | { ok: true; eventId: string; attendance: AttendanceStatus }
 | { ok: false; code: CheckInCode; retryAfterSeconds?: number };
export type ScanEffect = {code:CheckInCode;data:(ScannerDTO & { avatar?: PrivateAvatarRecord | null })|null;retryAfterSeconds:number};
