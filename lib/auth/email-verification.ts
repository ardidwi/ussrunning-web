import "server-only";
import { query } from "@/lib/db";
import { getEmailConfig, EmailConfigError } from "@/lib/email/config";
import { createVerificationProof, validVerificationProof, hashVerificationProof, verificationUrl } from "@/lib/email/proof";
import { verificationEmail } from "@/lib/email/templates";
import { createResendProvider } from "@/lib/email/providers/resend";
import { sendTransactionalEmail } from "@/lib/email/service";
import type { VerificationCode, VerificationResult } from "@/lib/email/types";
import { logEvent } from "@/lib/observability/logger";
import { VERIFICATION_POLICY, VERIFICATION_TYPE, budgetAllows, deferDelivery, drainVerificationEmails, readBudget, scheduleOpportunisticDrain, secondsUntilUtcMidnight, verificationDeliveryState } from "@/lib/email/outbox";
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
export async function issueEmailVerification(accountId: string, { onlyWithoutLiveLink = false } = {}): Promise<VerificationResult> {
  try {
    const config = getEmailConfig();
    // One click, then wait: an email still on its way, or one sent in the last 10 minutes, is the answer. Repeat
    // signups, sign-ins and resend clicks create nothing new.
    const current = await verificationDeliveryState(accountId);
    if (current.state === "waiting") return outcome({ ok: true, code: "VERIFICATION_QUEUED" });
    if (current.state === "recently_sent") return outcome({ ok: false, code: "VERIFICATION_RESEND_COOLDOWN", retryAfterSeconds: current.retryAfterSeconds });
    const token = createVerificationProof();
    // Policy floors: environment settings can only make the limits stricter (10 min between emails, 3 per 24h).
    const resendCooldown = Math.max(config.cooldownSeconds, VERIFICATION_POLICY.cooldownSeconds);
    const cooldown = onlyWithoutLiveLink ? Math.max(resendCooldown, config.ttlSeconds) : resendCooldown;
    const windowSeconds = Math.max(VERIFICATION_POLICY.windowSeconds, cooldown);
    const maxRequests = Math.min(config.maxRequests, VERIFICATION_POLICY.maxPerWindow);
    const rows = await query<{ code: VerificationCode; retry_after_seconds: number | null; delivery_id: string | null; recipient: string | null }>(
      "SELECT * FROM uss.issue_email_verification($1::uuid,$2,$3,$4,$5,$6)",
      [accountId, hashVerificationProof(token), config.ttlSeconds, cooldown, windowSeconds, maxRequests]);
    const row = rows[0];
    if (!row) return outcome({ ok: false, code: "VERIFICATION_UNAVAILABLE" });
    if (row.code !== "VERIFICATION_ISSUED") return outcome({ ok: row.code === "ACCOUNT_ALREADY_ACTIVE", code: row.code, ...(row.retry_after_seconds ? { retryAfterSeconds: row.retry_after_seconds } : {}) });
    if (!row.delivery_id || !row.recipient) return outcome({ ok: false, code: "VERIFICATION_UNAVAILABLE" });
    // Daily budget used up: keep the email in the outbox for tomorrow instead of asking the provider.
    if (!budgetAllows(await readBudget(), VERIFICATION_TYPE)) {
      await deferDelivery(row.delivery_id, secondsUntilUtcMidnight());
      return outcome({ ok: true, code: "VERIFICATION_QUEUED" }, row.delivery_id);
    }
    const provider = createResendProvider(config.apiKey, config.timeoutMs);
    const delivery = await sendTransactionalEmail(row.delivery_id, row.recipient, verificationEmail(verificationUrl(config.baseUrl, token), config.ttlSeconds / 60), config.from, provider);
    if (!delivery.ok && delivery.code === "EMAIL_DEFERRED") return outcome({ ok: true, code: "VERIFICATION_QUEUED" }, row.delivery_id);
    if (delivery.ok) scheduleOpportunisticDrain(async () =>
      drainVerificationEmails({ provider, from: config.from, baseUrl: config.baseUrl, ttlSeconds: config.ttlSeconds }, 2, await readBudget()));
    // retryAfterSeconds = the resend cooldown, so the verify screen can show its countdown straight away.
    return outcome(delivery.ok ? { ok: true, code: "VERIFICATION_ISSUED", retryAfterSeconds: resendCooldown } : { ok: false, code: delivery.code === "EMAIL_DELIVERY_UNCERTAIN" ? "EMAIL_DELIVERY_UNCERTAIN" : "EMAIL_DELIVERY_FAILED" }, row.delivery_id);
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
