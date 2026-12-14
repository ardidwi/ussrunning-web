/** Plain-English notices for /login?reason=… (037). Unknown reasons show nothing. */
export type LoginNotice = { title: string; body: string };
export const LOGIN_NOTICES = {
  "session-expired": { title: "Your session has expired.", body: "Sign in again to continue." },
  idle: {
    title: "You were signed out after 2 hours without activity.",
    body: "Admin sessions end when they're left idle, to keep member data safe. Sign in again to carry on.",
  },
  signed_out_all: {
    title: "You've been signed out on all devices.",
    body: "Sign in again to continue. Every device, including this one, needs a fresh sign-in.",
  },
  reauth: {
    title: "Please confirm it's you.",
    body: "This action needs a recent sign-in. Sign in again and we'll take you straight back.",
  },
} as const satisfies Record<string, LoginNotice>;
export type LoginReason = keyof typeof LOGIN_NOTICES;
export function loginNotice(reason: unknown): LoginNotice | null {
  return typeof reason === "string" && Object.hasOwn(LOGIN_NOTICES, reason) ? LOGIN_NOTICES[reason as LoginReason] : null;
}
/**
 * Reasons that must show the sign-in form even when a provider session is still present.
 * "idle": the admin idle clock refuses that session for the CMS, so bouncing it back to returnTo (/admin) would
 * send it straight back to the idle sign-out: a redirect loop that showed as a blank page (owner bug 2026-12-14).
 */
export function keepsSignInForm(reason: unknown): boolean {
  return reason === "session-expired" || reason === "reauth" || reason === "idle";
}
