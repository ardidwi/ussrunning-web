import "server-only";
import { AccountError } from "@/lib/auth/errors";

/** 037 owner decision: sensitive actions need a sign-in from the last 10 minutes. */
export const REAUTH_WINDOW_MINUTES = 10;

export function signedInRecently(startedAt: string | null, now = Date.now()): boolean {
  const started = startedAt ? Date.parse(startedAt) : Number.NaN;
  return Number.isFinite(started) && started <= now + 60_000 && now - started <= REAUTH_WINDOW_MINUTES * 60_000;
}

/**
 * Call AFTER the permission check, so an unauthorized caller is refused, not asked to sign in. Fails closed:
 * an unknown session start time requires a fresh sign-in. The UI sends the user to /login?reason=reauth.
 */
export async function requireRecentSignIn(): Promise<void> {
  let started: string | null = null;
  try {
    started = await (await import("@/lib/auth/session")).getSessionStartedAt();
  } catch {
    started = null;
  }
  if (!signedInRecently(started)) throw new AccountError("REAUTH_REQUIRED");
}
