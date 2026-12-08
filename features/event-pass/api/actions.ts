"use server";
import { getCurrentRegistration } from "@/lib/registrations/registration-actions";
import type { PassReference, PassScreenResult } from "../model";

/**
 * The signed-in member's own registration for one run (owner guard in getCurrentRegistration). Check-in uses the
 * permanent Member Card, so no Event Pass is read, issued or sent to the browser here.
 */
export async function readRunRegistration(
  reference: PassReference,
): Promise<PassScreenResult> {
  const registration = await getCurrentRegistration({
    eventId: reference.eventId,
    registrationId: reference.registrationId,
  });
  if (!registration.ok) return registration;
  return { ok: true, data: { registration: registration.data } };
}
