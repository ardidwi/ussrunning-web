import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neondatabase/auth/server";
import { getAuthenticatedUser, getSessionStartedAt } from "./session";
import { readSessionEnd } from "./session-cutoff";
import { safeReturnPath } from "./return-path";

/** Set by proxy.ts on protected routes (server-generated, overwrites any client value). */
export const REQUEST_PATH_HEADER = "x-uss-path";

/**
 * Session presence for routing only (P0b) - never authorization; the destination's own server guards still decide.
 * - "none":    no session cookie at all (never signed in, or signed out).
 * - "expired": a session cookie the provider no longer accepts.
 * - "signed_out_all": a provider session ended by "sign out all devices" (037 cutoff).
 * - "active":  a provider-validated session that the account's 037 cutoff still accepts. Only the cutoff is read.
 * - "unknown": the auth service could not answer (outage). Callers must not treat this as signed out.
 * A session ended by a suspend/deactivate counts as "expired"; the sign-in then reports the account status.
 */
export type SessionPresence = "active" | "none" | "expired" | "signed_out_all" | "unknown";
export async function sessionPresence(): Promise<SessionPresence> {
  try {
    if (!(await cookies()).has(NEON_AUTH_SESSION_COOKIE_NAME)) return "none";
    const user = await getAuthenticatedUser();
    if (!user) return "expired";
    const ended = await readSessionEnd(user.providerUserId, await getSessionStartedAt());
    return ended === "signed_out_all" ? "signed_out_all" : ended ? "expired" : "active";
  } catch {
    return "unknown";
  }
}

/** Keeps signed-in members off the sign-in and join forms. An outage counts as "not signed in" so the forms stay usable. */
export async function hasActiveSession(): Promise<boolean> {
  return (await sessionPresence()) === "active";
}

/**
 * Private shells (MY USS, admin) ask for sign-in instead of rendering a member shell around a "session expired"
 * notice. The proxy already redirects requests with no cookie; this covers a cookie the provider no longer accepts.
 * During an auth outage the page renders and its own guards show the service error.
 */
export async function redirectWhenSessionEnded(): Promise<void> {
  const presence = await sessionPresence();
  if (presence !== "none" && presence !== "expired" && presence !== "signed_out_all") return;
  const returnTo = safeReturnPath((await headers()).get(REQUEST_PATH_HEADER) ?? "/dashboard");
  const login = new URLSearchParams({ returnTo });
  if (presence === "expired") login.set("reason", "session-expired");
  if (presence === "signed_out_all") login.set("reason", "signed_out_all");
  redirect("/login?" + login.toString());
}
