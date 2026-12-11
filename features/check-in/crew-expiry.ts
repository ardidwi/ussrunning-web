export const CREW_EXPIRY_GRACE_HOURS = 3;

/** Default Event Crew assignment expiry: end of the run's check-in window plus three hours.
 *  The window ends at checkin_closes_at, or ends_at when no close time is set (same rule as check-in).
 *  Returns null when neither is set or the default is already past, so the super admin must choose. */
export function crewExpiryDefault(checkinClosesAt: string | null, endsAt: string | null, now = Date.now()): string | null {
  const closes = Date.parse(checkinClosesAt ?? endsAt ?? "");
  if (!Number.isFinite(closes)) return null;
  const expiry = closes + CREW_EXPIRY_GRACE_HOURS * 3_600_000;
  return expiry > now ? new Date(expiry).toISOString() : null;
}

/** datetime-local value (YYYY-MM-DDTHH:mm) in the browser's own time zone. */
export function localInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
