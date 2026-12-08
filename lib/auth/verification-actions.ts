"use server";
import { getCurrentAccount } from "./account-provisioning";
import { issueEmailVerification } from "./email-verification";
import type { VerificationResult } from "@/lib/email/types";
/** Request/resend are the same own-account contract. Optional navigation intent never selects an account. No email lookup or client IDs. */
export async function requestOwnEmailVerification(returnTo?: string): Promise<VerificationResult> {
  try {
    const account = await getCurrentAccount();
    if (!account) return { ok: false, code: "UNAUTHENTICATED" };
    return await issueEmailVerification(account.id, { returnTo });
  } catch { return { ok: false, code: "VERIFICATION_UNAVAILABLE" }; }
}
