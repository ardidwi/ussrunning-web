/**
 * AUDIT-02: browser POST allowlist for the Neon Auth pass-through (app/api/auth/[...path]/route.ts).
 * Only `sign-out` is exposed: it can only end the caller's own provider session. Everything else
 * (sign-up/*, sign-in/*, password, email, user and session management) is served by server-side flows.
 */
export const BROWSER_AUTH_POST_PATHS: ReadonlySet<string> = new Set(["sign-out"]);

export function isBrowserAuthPostAllowed(path: readonly string[] | undefined): boolean {
  if (!Array.isArray(path) || path.length === 0 || path.some(segment => typeof segment !== "string" || !segment)) return false;
  return BROWSER_AUTH_POST_PATHS.has(path.join("/"));
}
