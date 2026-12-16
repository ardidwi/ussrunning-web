"use server";
import { getCurrentRegistration } from "@/lib/registrations/registration-actions";
import type { PassReference, PassScreenResult } from "../model";

function passReference(value: unknown): PassReference | null {
  if (!value || typeof value !== "object") return null;
  const { eventId, registrationId } = value as Record<string, unknown>;
  return typeof eventId === "string" && typeof registrationId === "string" ? { eventId, registrationId } : null;
}

/**
 * The signed-in member's own registration for one run (owner guard in getCurrentRegistration). Check-in uses the
 * permanent Member Card, so no Event Pass is read, issued or sent to the browser here.
 * A "use server" export is also a POST endpoint: a call without a valid reference (production 2026-12-09: the
 * removed readPassEntry threw "Cannot read properties of undefined (reading 'eventId')") is answered as not
 * found instead of throwing.
 */
export async function readRunRegistration(
  reference: PassReference,
): Promise<PassScreenResult> {
  const ref = passReference(reference);
  if (!ref) return { ok: false, code: "REGISTRATION_NOT_FOUND" };
  const registration = await getCurrentRegistration(ref);
  if (!registration.ok) return registration;
  return { ok: true, data: { registration: registration.data } };
}
