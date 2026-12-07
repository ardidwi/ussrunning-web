import "server-only";
import { query } from "@/lib/db";
import type { EmailContent, EmailProvider, DeliveryResult } from "./types";
import { logEvent } from "@/lib/observability/logger";
import { deferDelivery, deferSeconds } from "./outbox";
/** Claim once, commit, call provider outside any transaction, then persist sanitized outcome. */
export async function sendTransactionalEmail(deliveryId: string, recipient: string, content: EmailContent, from: string, provider: EmailProvider): Promise<DeliveryResult> {
  let stage: "claim" | "provider" | "record" = "claim";
  try {
    const rows = await query<{ idempotency_key: string }>(`UPDATE uss.notification_deliveries SET status='sending',provider=$3,attempt_count=attempt_count+1
      WHERE id=$1 AND recipient=$2 AND status='queued' RETURNING idempotency_key`, [deliveryId, recipient, provider.name]);
    if (!rows[0]?.idempotency_key) {
      logEvent("warn", "email.delivery_state_uncertain", { deliveryId, provider: provider.name, stage: "claim" });
      return { ok: false, code: "EMAIL_DELIVERY_UNCERTAIN" };
    }
    stage = "provider";
    let result;
    try { result = await provider.send({ ...content, to: recipient, from, idempotencyKey: rows[0].idempotency_key }); }
    catch { result = { ok: false, code: "EMAIL_DELIVERY_FAILED" } as const; }
    stage = "record";
    if (result.ok) {
      // Provider ACCEPTANCE only (a message id was issued); inbox delivery is not observable here.
      logEvent("info", "email.provider_accepted", { deliveryId, provider: provider.name });
      await query(`UPDATE uss.notification_deliveries SET status='sent',provider_message_id=$2,sent_at=clock_timestamp(),last_error_code=NULL,last_error_summary=NULL WHERE id=$1 AND status='sending'`, [deliveryId, result.messageId]);
      return { ok: true, code: "EMAIL_SENT" };
    }
    if ("deferred" in result && result.deferred) {
      // Quota, rate limit or provider 5xx: not accepted. Keep the email in the outbox; the cron sends it later.
      const seconds = deferSeconds(result);
      logEvent("warn", "email.outbox_deferred", { deliveryId, provider: provider.name, retryAfterSeconds: seconds });
      if (await deferDelivery(deliveryId, seconds)) return { ok: false, code: "EMAIL_DEFERRED" };
    }
    // A timeout is ambiguous: the provider may still have accepted the message (same idempotency key on retry).
    logEvent(result.code === "EMAIL_PROVIDER_TIMEOUT" ? "warn" : "error", result.code === "EMAIL_PROVIDER_TIMEOUT" ? "email.provider_timeout" : "email.provider_rejected", { deliveryId, provider: provider.name, code: result.code });
    await query(`UPDATE uss.notification_deliveries SET status='failed',failed_at=clock_timestamp(),last_error_code=$2,last_error_summary='Transactional email delivery did not complete.' WHERE id=$1 AND status='sending'`, [deliveryId, result.code]);
    return { ok: false, code: "EMAIL_DELIVERY_FAILED" };
  } catch (error) {
    // A database failure after the provider call leaves the row in 'sending': reconciliation is documented.
    logEvent("error", "email.delivery_state_uncertain", { deliveryId, provider: provider.name, stage, cause: error });
    return { ok: false, code: "EMAIL_DELIVERY_UNCERTAIN" };
  }
}
