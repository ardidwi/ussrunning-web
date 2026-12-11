import "server-only";
import { cache } from "react";
import { getAuthenticatedUser, getSessionStartedAt, requireAuthenticatedUser } from "./session";
import { readSessionEnd } from "./session-cutoff";
import { provisionAuthenticatedIdentity } from "./account-repository";
import { assertIdentityCutoverSafe } from "./legacy-cutover";
import type { CurrentAccount } from "./types";
/** Idempotent first trusted account access; no caller-supplied identity or callback assumptions. */
export const getCurrentAccount = cache(async (): Promise<CurrentAccount | null> => {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  // 037: a session that started before the account's cutoff (sign out all devices, suspend) is signed out.
  if (await readSessionEnd(user.providerUserId, await getSessionStartedAt())) return null;
  await assertIdentityCutoverSafe(user.providerUserId);
  return provisionAuthenticatedIdentity(user);
});
export async function provisionCurrentAccount(): Promise<CurrentAccount> {
  const user = await requireAuthenticatedUser();
  await assertIdentityCutoverSafe(user.providerUserId);
  return provisionAuthenticatedIdentity(user);
}
