// 037: client side of the 10-minute re-auth rule. Nothing was changed on the server when this code comes back.
export const REAUTH_REQUIRED = "REAUTH_REQUIRED";

export function reauthHref(returnTo: string): string {
  return `/login?reason=reauth&returnTo=${encodeURIComponent(returnTo)}`;
}

/** Sends the browser to sign in again and come back here. Returns true when it did. */
export function redirectForReauth(code: unknown): boolean {
  if (code !== REAUTH_REQUIRED || typeof window === "undefined") return false;
  window.location.assign(reauthHref(window.location.pathname + window.location.search));
  return true;
}
