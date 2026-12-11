import "server-only";
import { cache } from "react";
import { getAuth, isAuthConfigured } from "./server";
import { AccountError } from "./errors";
import { readProviderIdentity } from "./identity";
import type { AuthenticatedUser } from "./types";
type ProviderSession = { user: AuthenticatedUser; startedAt: string | null };
function startedAt(session: unknown): string | null {
  const value = session && typeof session === "object" ? (session as { createdAt?: unknown }).createdAt : undefined;
  const time = value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
/** React request-local memoization, never a global session/user cache. */
const readProviderSession = cache(async (): Promise<ProviderSession | null> => {
  if (!isAuthConfigured()) throw new AccountError("AUTH_NOT_CONFIGURED");
  try {
    const { data, error } = await getAuth().getSession();
    if (error) {
      if (error.status === 401) return null;
      throw new AccountError("AUTH_UNAVAILABLE");
    }
    return data?.user ? { user: readProviderIdentity(data.user), startedAt: startedAt((data as { session?: unknown }).session) } : null;
  } catch (error) {
    if (error instanceof AccountError) throw error;
    throw new AccountError("AUTH_UNAVAILABLE");
  }
});
export const getAuthenticatedUser = cache(async (): Promise<AuthenticatedUser | null> => (await readProviderSession())?.user ?? null);
/** 037: when the provider session began (ISO), for the session cutoff, idle timeout and re-auth. */
export async function getSessionStartedAt(): Promise<string | null> {
  return (await readProviderSession())?.startedAt ?? null;
}
export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) throw new AccountError("UNAUTHENTICATED");
  return user;
}
