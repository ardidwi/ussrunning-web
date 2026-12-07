import "server-only";
import { query } from "@/lib/db";
import { getEmailConfig, EmailConfigError } from "@/lib/email/config";
import { createVerificationProof, validVerificationProof, hashVerificationProof, verificationUrl } from "@/lib/email/proof";
import { verificationEmail } from "@/lib/email/templates";
import { createResendProvider } from "@/lib/email/providers/resend";
import { sendTransactionalEmail } from "@/lib/email/service";
import type { VerificationCode, VerificationResult } from "@/lib/email/types";
import { logEvent } from "@/lib/observability/logger";
/** D5.3: verification outcome codes only - never the token, its hash, the URL or the recipient. */
function outcome(result: VerificationResult, deliveryId?: string | null): VerificationResult {
  const level = result.ok ? "info" : ["VERIFICATION_RESEND_COOLDOWN", "VERIFICATION_RATE_LIMITED", "ACCOUNT_ALREADY_ACTIVE"].includes(result.code) ? "warn" : "error";
  logEvent(level, "email.verification", { code: result.code, ...(deliveryId ? { deliveryId } : {}) });
  return result;
}
/**
 * Internal only: caller must supply account resolved from the trusted provider session.
 * `onlyWithoutLiveLink` (automatic sends on sign-in): use the link lifetime as the cooldown, so a new link is issued
 * only when no link from the last TTL exists. Issuing invalidates older links, so this keeps a link the member already
 * received working. The SQL function returns VERIFICATION_RESEND_COOLDOWN in that case.
 */
export async function issueEmailVerification(accountId: string, { onlyWithoutLiveLink = false, returnTo }: { onlyWithoutLiveLink?: boolean; returnTo?: string } = {}): Promise<VerificationResult> {
  try {
    const config = getEmailConfig();
    const token = createVerificationProof();
    const cooldown = onlyWithoutLiveLink ? Math.max(config.cooldownSeconds, config.ttlSeconds) : config.cooldownSeconds;
    const windowSeconds = Math.max(config.windowSeconds, cooldown);
    const rows = await query<{ code: VerificationCode; retry_after_seconds: number | null; delivery_id: string | null; recipient: string | null }>(
      "SELECT * FROM uss.issue_email_verification($1::uuid,$2,$3,$4,$5,$6)",
      [accountId, hashVerificationProof(token), config.ttlSeconds, cooldown, windowSeconds, config.maxRequests]);
    const row = rows[0];
    if (!row) return outcome({ ok: false, code: "VERIFICATION_UNAVAILABLE" });
    if (row.code !== "VERIFICATION_ISSUED") return outcome({ ok: row.code === "ACCOUNT_ALREADY_ACTIVE", code: row.code, ...(row.retry_after_seconds ? { retryAfterSeconds: row.retry_after_seconds } : {}) });
    if (!row.delivery_id || !row.recipient) return outcome({ ok: false, code: "VERIFICATION_UNAVAILABLE" });
    const delivery = await sendTransactionalEmail(row.delivery_id, row.recipient, verificationEmail(verificationUrl(config.baseUrl, token, returnTo), config.ttlSeconds / 60), config.from, createResendProvider(config.apiKey, config.timeoutMs));
    // retryAfterSeconds = the normal resend cooldown, so the verify screen can show "Resend in Xs" straight away.
    return outcome(delivery.ok ? { ok: true, code: "VERIFICATION_ISSUED", retryAfterSeconds: config.cooldownSeconds } : delivery, row.delivery_id);
  } catch (error) { return outcome({ ok: false, code: error instanceof EmailConfigError ? "EMAIL_NOT_CONFIGURED" : "VERIFICATION_UNAVAILABLE" }); }
}
export async function verifyEmailProof(token: unknown): Promise<VerificationResult> {
  if (!validVerificationProof(token)) return { ok: false, code: "VERIFICATION_INVALID" };
  try {
    const rows = await query<{ code: VerificationCode }>("SELECT uss.consume_email_verification($1) AS code", [hashVerificationProof(token)]);
    const code = rows[0]?.code || "VERIFICATION_UNAVAILABLE";
    return { ok: code === "VERIFICATION_SUCCESS" || code === "ACCOUNT_ALREADY_ACTIVE", code };
  } catch { return { ok: false, code: "VERIFICATION_UNAVAILABLE" }; }
}
