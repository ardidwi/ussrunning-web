"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { executeAuthFlow, failureDiagnostic } from "./flow-service";
import { getAuth, isAuthConfigured } from "./server";
import type { AuthOperation, AuthResult } from "./contract";
import { logEvent } from "@/lib/observability/logger";
import { currentRequestContext } from "@/lib/observability/request-context";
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
