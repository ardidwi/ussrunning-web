import type { ScanResult, CheckInCode } from "@/lib/checkin/check-in-types";
import { parseMemberIdInput } from "@/lib/member/member-id-contract";
export type ScannerContext = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  status: string;
};
export type ContextResult =
  { ok: true; data: ScannerContext } | { ok: false; code: string };
export type ScannerResult = ScanResult | { ok: false; code: "NETWORK_ERROR" };
/** Owner wording when the check-in outcome is unknown. Reconcile before offering a retry. */
export const CORRECTED_ATTENDANCE_MESSAGE = "Attendance was corrected by an admin. Do not check in again; ask a super admin to restore it.";
export const UNCERTAIN_SCAN_MESSAGE = "We couldn't confirm the result. Check your status before trying again.";
export function uncertainScan(code: string) {
  return code === "CONFLICT" || code === "SERVER_ERROR" || code === "NETWORK_ERROR";
}
export const scanMessages: Record<CheckInCode | "NETWORK_ERROR", string> = {
  CHECK_IN_SUCCESS: "Checked in",
  ALREADY_CHECKED_IN: "Already checked in",
  ATTENDANCE_CORRECTED: CORRECTED_ATTENDANCE_MESSAGE,
  PASS_INVALID: "This Event Pass is not valid. Scan the runner's Member Card instead.",
  PASS_REVOKED: "This Event Pass is no longer valid.",
  PASS_EXPIRED: "This Event Pass has expired.",
  WRONG_EVENT:
    "This pass belongs to another event. Confirm the event with the participant.",
  REGISTRATION_CANCELLED: "This registration has been cancelled.",
  REGISTRATION_NOT_CONFIRMED:
    "This registration is not confirmed. Waitlisted registrations cannot check in.",
  ACCOUNT_INELIGIBLE: "This member account is not eligible for check-in.",
  CHECK_IN_NOT_OPEN: "Check-in has not opened yet.",
  CHECK_IN_CLOSED: "Check-in is closed.",
  CHECK_IN_DISABLED: "Check-in is disabled for this event.",
  CHECK_IN_WINDOW_UNCONFIGURED:
    "Check-in times are not available. Contact the event lead.",
  CHECK_IN_RATE_LIMITED: "Too many scan requests. Wait before scanning again.",
  CHECK_IN_NOT_CONFIGURED:
    "Check-in is not available yet. Contact the event lead.",
  FORBIDDEN: "Your account cannot check in participants.",
  CONFLICT: UNCERTAIN_SCAN_MESSAGE,
  SERVER_ERROR: UNCERTAIN_SCAN_MESSAGE,
  NETWORK_ERROR: UNCERTAIN_SCAN_MESSAGE,
  UNAUTHENTICATED: "Sign in with an authorized crew account to continue.",
  EMAIL_NOT_VERIFIED:
    "Verify your crew account email before checking in participants.",
  ACCOUNT_SUSPENDED: "This crew account is suspended.",
  ACCOUNT_DEACTIVATED: "This crew account is no longer active.",
  MEMBER_NOT_FOUND: "No USS member matches this card or ID. Check the ID and try again.",
  MEMBER_BARCODE_INVALID:
    "This is not a USS Member Card, USS ID or Event Pass. Scan the Member Card or type the USS ID.",
  NOT_REGISTERED_FOR_EVENT: "Not registered for this run.",
  PROFILE_INCOMPLETE:
    "This member's profile is not complete yet. Ask them to finish their USS ID before check-in.",
  WALK_INS_OFF: "Walk-ins are off for this run. Only registered members can check in.",
  EVENT_FULL: "This run is full. The walk-in was not added.",
  ALREADY_REGISTERED: "This member already has a registration for this run. Scan their Member Card again.",
  EVENT_NOT_ELIGIBLE: "Walk-ins cannot be added to this run.",
};
export function blockedCode(code: string) {
  return [
    "FORBIDDEN",
    "INSUFFICIENT_PERMISSION",
    "UNAUTHENTICATED",
    "EMAIL_NOT_VERIFIED",
    "ACCOUNT_SUSPENDED",
    "ACCOUNT_DEACTIVATED",
    "ACCOUNT_NOT_PROVISIONED",
  ].includes(code);
}
export function passShape(value: string) {
  return /^USS-EVENT:1:[A-Za-z0-9_-]{43}$/.test(value);
}
/** Member Card barcode (USS-<UUID v4>), typed USS ID, or a legacy Event Pass. The server re-validates. */
export function memberCardShape(value: string) {
  return /^USS-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/i.test(value.trim());
}
export function scanShape(value: string) {
  const text = value.trim();
  return passShape(text) || memberCardShape(text) || parseMemberIdInput(text) !== null;
}
export function retrySeconds(result: ScannerResult) {
  return !result.ok &&
    result.code === "CHECK_IN_RATE_LIMITED" &&
    typeof result.retryAfterSeconds === "number" &&
    Number.isFinite(result.retryAfterSeconds)
    ? Math.min(3600, Math.max(1, Math.ceil(result.retryAfterSeconds)))
    : 0;
}
/** One acknowledgement per detection burst; no time-based automatic resubmission. */
export function scanLatch() {
  let locked = false;
  return {
    take() {
      if (locked) return false;
      locked = true;
      return true;
    },
    release() {
      locked = false;
    },
  };
}
export function scopedResult(
  result: ScannerResult,
  eventId: string,
): ScannerResult {
  return result.ok &&
    (result.data.event.id !== eventId ||
      result.data.registration.status !== "confirmed" ||
      result.data.checkIn.status !== "checked_in")
    ? { ok: false, code: "SERVER_ERROR" }
    : result;
}
export function cameraFailure(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError"
    ? "denied"
    : "unavailable";
}
/** Canonical admin location of the crew scanner (D2.10); /dashboard/check-in redirects here. */
export function checkInHref(eventId?: string) {
  return eventId ? `/admin?module=check-in&event=${encodeURIComponent(eventId)}` : "/admin?module=check-in";
}
