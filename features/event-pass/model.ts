import type { RegistrationDTO } from "@/lib/registrations/registration-types";
export type PassReference = { eventId: string; registrationId: string };
/**
 * Member view of one run registration. Check-in uses the permanent Member Card, so this result never carries an
 * Event Pass credential (docs/investigations/scanner-member-card.md).
 */
export type PassScreenResult =
  | { ok: true; data: { registration: RegistrationDTO } }
  | { ok: false; code: string };
export const memberCardHref = "/dashboard/member-card";
export const passMessages: Record<string, string> = {
  REGISTRATION_NOT_FOUND:
    "We couldn't find this registration. Open your registration history for the correct link.",
  REGISTRATION_VALIDATION_ERROR:
    "This registration link is incomplete or invalid. Open your registration history for the correct link.",
  NETWORK_ERROR:
    "We couldn't connect. Refresh to check your registration before trying again.",
};
/** Bookmarked links keep working: /dashboard/registrations/<id>?eventId=<event>. Resource ids only. */
export function passPath(ref: PassReference) {
  return `/dashboard/registrations/${encodeURIComponent(ref.registrationId)}?eventId=${encodeURIComponent(ref.eventId)}`;
}
