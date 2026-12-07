import "server-only";
import { getAuthenticatedUser } from "./session";
/**
 * Presence only (P0b): whether this request carries a live provider session. Used to keep signed-in members off the
 * sign-in and join forms; no account data is read, and the destination's own server guard still decides access.
 * Errors count as "not signed in" so an auth outage never blocks the forms.
 */
export async function hasActiveSession(): Promise<boolean> {
  try {
    return (await getAuthenticatedUser()) !== null;
  } catch {
    return false;
  }
}
