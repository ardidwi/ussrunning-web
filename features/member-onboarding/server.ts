import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getOwnMemberProfile } from "@/lib/member/profile-actions";
import { ownRecord } from "@/lib/member/member-read";

export const loadOnboarding = cache(getOwnMemberProfile);

export const ONBOARDING_PATH = "/dashboard/onboarding";
/** Session/account-state failures: the onboarding step cannot fix these, so the page's own guarded loaders render them. */
const SESSION_STATES = new Set(["UNAUTHENTICATED", "AUTH_NOT_CONFIGURED", "AUTH_UNAVAILABLE", "EMAIL_NOT_VERIFIED",
  "ACCOUNT_SUSPENDED", "ACCOUNT_DEACTIVATED"]);

/**
 * AUDIT P2-8 routing decision for member pages (fail closed for the completion gate):
 * - incomplete profile -> onboarding;
 * - missing profile row / unprovisioned account -> onboarding;
 * - any other read failure (DB/provider) -> onboarding, which re-reads and shows its own sanitized, retryable
 *   ServiceFeedback. Nothing about the failure is put in the URL or rendered here;
 * - session/account-state errors -> no redirect (existing page guards show sign-in / account status).
 * Onboarding itself never calls this helper, so there is no redirect loop.
 */
export async function incompleteMemberRedirect(read: () => Promise<{ missing_fields: string[] }>): Promise<string | null> {
  try {
    const record = await read();
    return record.missing_fields.length ? ONBOARDING_PATH : null;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
    return SESSION_STATES.has(code) ? null : ONBOARDING_PATH;
  }
}

const routing = cache(() => incompleteMemberRedirect(ownRecord));

export async function redirectIncompleteMember() {
  const target = await routing();
  if (target) redirect(target);
}
