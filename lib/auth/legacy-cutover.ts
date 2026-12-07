import "server-only";
import { createHash } from "node:crypto";
import { query } from "@/lib/db";
import { AccountError } from "./errors";
/**
 * TEMPORARY (P0a/P0, issue #35): provider identities whose USS account is created by an owner-approved,
 * reviewed maintenance transaction instead of first sign-in. Until that runs, automatic provisioning would
 * issue the next member number. Entries are SHA-256 of the provider user id (no email or name in source).
 * Remove each entry in the same change that records the completed maintenance.
 */
export const RESERVED_PROVIDER_IDENTITY_HASHES: ReadonlySet<string> = new Set<string>([
  // Issue #35 target account (founding member number). Provider identity created 2026-12-07T11:10Z.
  "6b3c6a5cf7e354627b77ac14b471fa8e77eef9d49b10a384494528a575c3d45f",
]);
export function isReservedProviderIdentity(providerUserId: string, reserved: ReadonlySet<string> = RESERVED_PROVIDER_IDENTITY_HASHES) {
  return reserved.size > 0 && reserved.has(createHash("sha256").update(providerUserId).digest("hex"));
}
/** Until an operator-reviewed crosswalk exists, do not issue a second permanent identity. */
export async function assertIdentityCutoverSafe(providerUserId: string, reserved: ReadonlySet<string> = RESERVED_PROVIDER_IDENTITY_HASHES) {
  const existing = await query<{ id: string }>("SELECT id FROM uss.accounts WHERE auth_provider_user_id=$1", [providerUserId]);
  if (existing.length) return;
  if (isReservedProviderIdentity(providerUserId, reserved)) throw new AccountError("MEMBERSHIP_SETUP_PENDING");
  const table = await query<{ present: string | null }>("SELECT to_regclass('public.user_profiles')::text AS present");
  if (table[0]?.present) {
    const legacy = await query<{ found: boolean }>("SELECT EXISTS(SELECT 1 FROM public.user_profiles WHERE auth_user_id::text=$1) AS found", [providerUserId]);
    if (legacy[0]?.found) throw new AccountError("ACCOUNT_NOT_PROVISIONED");
  }
}
