"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { executeAuthFlow, failureDiagnostic } from "./flow-service";
import { getAuth, isAuthConfigured } from "./server";
import type { AuthOperation, AuthResult } from "./contract";
import { logEvent } from "@/lib/observability/logger";
import { currentRequestContext } from "@/lib/observability/request-context";
import { query } from "@/lib/db";
import { requireActiveAccount } from "./guards";
import { AccountError } from "./errors";
import { requireRecentSignIn } from "@/lib/authz/reauth";
/** Sanitized failure codes only: never the email, password, token or a provider message. */
const quietFailures = new Set(["VALIDATION_ERROR"]);
export async function runAuthOperation(operation: AuthOperation, input: FormData, returnTo?: string): Promise<AuthResult> {
  const result = await executeAuthFlow(operation, input, returnTo);
  if (result.state === "error" && !quietFailures.has(result.code)) {
    const { requestId } = await currentRequestContext();
    // P0a hotfix: the failure's origin (path, raw code shape, HTTP status) rides on the same line as the requestId.
    const diagnostic = failureDiagnostic(result);
    logEvent(["AUTH_UNAVAILABLE", "UNKNOWN_ERROR"].includes(result.code) ? "error" : "warn", "auth.failure", { operation, code: result.code, ...(diagnostic ? { diagnostic } : {}) }, requestId);
  }
  if (["signed_in","verified","already_verified","password_reset"].includes(result.state)) revalidatePath("/dashboard", "layout");
  return result;
}
export async function signOutAccount(): Promise<{ ok: boolean }> {
  if (!isAuthConfigured()) return { ok: false };
  try { const result = await getAuth().signOut(); if (result.error) return { ok: false }; revalidatePath("/dashboard", "layout"); return { ok: true }; }
  catch { return { ok: false }; }
}
/** Form action for the member shell: ends the provider session, then returns home. */
export async function signOut(): Promise<void> {
  const result = await signOutAccount();
  if (!result.ok) throw new Error("Sign out is unavailable. Try again.");
  redirect("/");
}

/**
 * 037: "Sign out all devices" for the signed-in member. Sets the account's session cutoff (audited as
 * self), asks Neon Auth to revoke its sessions too (best effort; the cutoff alone already ends them in
 * this app), signs out here, then shows the sign-in page with a plain message.
 */
export async function signOutEverywhere(): Promise<{ ok: false; code: string }> {
  let accountId: string;
  try {
    accountId = (await requireActiveAccount()).id;
    await requireRecentSignIn();
  } catch (error) {
    return { ok: false, code: error instanceof AccountError ? error.code : "SERVER_ERROR" };
  }
  try {
    const [row] = await query<{ code: string }>("SELECT code FROM uss.revoke_account_sessions($1,$1,NULL)", [accountId]);
    if (row?.code !== "OK") return { ok: false, code: row?.code ?? "SERVER_ERROR" };
  } catch (error) {
    logEvent("error", "auth.failure", { operation: "sign_out_everywhere", code: "SERVER_ERROR", cause: error });
    return { ok: false, code: "SERVER_ERROR" };
  }
  try { await getAuth().revokeSessions(); } catch { /* the app-side cutoff already ended every session */ }
  await signOutAccount();
  redirect("/login?reason=signed_out_all");
}
