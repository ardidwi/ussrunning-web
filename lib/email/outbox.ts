import "server-only";
import { getSql, query } from "@/lib/db";
import { emailBudget } from "./config";
import { createVerificationProof, hashVerificationProof, verificationUrl } from "./proof";
import { verificationEmail } from "./templates";
import type { EmailProvider, ProviderResult } from "./types";
import { logEvent } from "@/lib/observability/logger";

/**
 * Email outbox on top of uss.notification_deliveries (no second queue). Every email is a row first, then a send.
 * A temporary provider refusal (quota, rate limit, 5xx) leaves the row queued with next_attempt_at and
 * last_error_code='EMAIL_DEFERRED': it is never dropped and the deferral never counts as an attempt. The 5-minute
 * notification cron drains due rows, verification first and welcome last, inside a daily budget taken from this
 * ledger. Logs carry ids and counts only, never recipients, links or tokens.
 */
export const VERIFICATION_TYPE = "account.verify_email";
export const DEFERRED_CODE = "EMAIL_DEFERRED";
/** One click, then wait: one active verification email per account, max 3 per 24h, a new one at most every 10 min. */
export const VERIFICATION_POLICY = { cooldownSeconds: 600, windowSeconds: 86400, maxPerWindow: 3, overdueHours: 20 } as const;

/** Lower sends first. Verification (and any future password-reset mail) before event mail, welcome last. */
export function priorityRank(notificationType: string): number {
  if (notificationType === VERIFICATION_TYPE || notificationType === "account.password_reset") return 0;
  return notificationType === "member_welcome" ? 2 : 1;
}
export interface Budget { dailyLimit: number; reserved: number; used: number; remaining: number }
/** Sends today (UTC day) from the ledger, including sends in flight, so the guard is never optimistic. */
export async function readBudget(): Promise<Budget> {
  const { dailyLimit, reserved } = emailBudget();
  const rows = await query<{ used: number }>(`SELECT count(*)::int used FROM uss.notification_deliveries
    WHERE (status='sent' AND sent_at>=date_trunc('day',clock_timestamp(),'UTC'))
       OR (status='sending' AND COALESCE(claimed_at,queued_at)>=date_trunc('day',clock_timestamp(),'UTC'))`);
  const used = rows[0]?.used ?? 0;
  return { dailyLimit, reserved, used, remaining: Math.max(0, dailyLimit - used) };
}
/**
 * Activation (and reset) mail always goes to the provider: its 429 is the authority on the real quota, which does not
 * follow the UTC day (production 2026-12-08: 120 accepted sends in one UTC day on the 100/day plan). Other mail stops
 * when the ledger shows only the reserve left, so those sends stay available for activation emails.
 */
export function budgetAllows(budget: Budget, notificationType: string): boolean {
  return priorityRank(notificationType) === 0 ? true : budget.remaining > budget.reserved;
}
/**
 * Puts a row back in the queue for later. A claimed attempt the provider refused is not counted, and the provider
 * idempotency window restarts, so a long wait can never turn a deferred email into a terminal failure.
 */
export async function deferDelivery(id: string, seconds: number): Promise<boolean> {
  const rows = await query<{ id: string }>(`UPDATE uss.notification_deliveries SET status='queued',
      attempt_count=CASE WHEN status='sending' THEN greatest(attempt_count-1,0) ELSE attempt_count END,
      first_attempt_at=CASE WHEN (CASE WHEN status='sending' THEN greatest(attempt_count-1,0) ELSE attempt_count END)=0 THEN NULL ELSE first_attempt_at END,
      claim_id=NULL,claimed_at=NULL,retryable=false,failed_at=NULL,
      next_attempt_at=clock_timestamp()+make_interval(secs=>$2),last_error_code='${DEFERRED_CODE}',last_error_summary=NULL
    WHERE id=$1 AND status IN ('queued','sending','failed') AND cancelled_at IS NULL RETURNING id`, [id, Math.min(86400, Math.max(60, Math.ceil(seconds)))]);
  return Boolean(rows[0]);
}
export function deferSeconds(result: ProviderResult): number {
  return !result.ok && result.retryAfterSeconds ? result.retryAfterSeconds : 3600;
}

export type VerificationDeliveryState =
  | { state: "none"; accountStatus: string | null }
  | { state: "waiting"; accountStatus: string }
  | { state: "recently_sent"; accountStatus: string; retryAfterSeconds: number };
/** Current verification email for an account: one still waiting, one sent in the last 10 minutes, or none. */
export async function verificationDeliveryState(accountId: string): Promise<VerificationDeliveryState> {
  const rows = await query<{ account_status: string; waiting: boolean; retry_after: number | null }>(`SELECT a.status account_status,
      EXISTS(SELECT 1 FROM uss.notification_deliveries d WHERE d.account_id=a.id AND d.notification_type=$2 AND d.cancelled_at IS NULL
        AND d.queued_at>clock_timestamp()-interval '7 days'
        AND (d.status='queued' OR (d.status='sending' AND COALESCE(d.claimed_at,d.queued_at)>clock_timestamp()-interval '10 minutes'))) waiting,
      (SELECT ceil(extract(epoch FROM max(d.sent_at)+make_interval(secs=>$3)-clock_timestamp()))::int FROM uss.notification_deliveries d
        WHERE d.account_id=a.id AND d.notification_type=$2 AND d.status='sent' AND d.sent_at>clock_timestamp()-make_interval(secs=>$3)) retry_after
    FROM uss.accounts a WHERE a.id=$1`, [accountId, VERIFICATION_TYPE, VERIFICATION_POLICY.cooldownSeconds]);
  const row = rows[0];
  if (!row) return { state: "none", accountStatus: null };
  if (row.account_status !== "pending_verification") return { state: "none", accountStatus: row.account_status };
  if (row.waiting) return { state: "waiting", accountStatus: row.account_status };
  if (row.retry_after && row.retry_after > 0) return { state: "recently_sent", accountStatus: row.account_status, retryAfterSeconds: row.retry_after };
  return { state: "none", accountStatus: row.account_status };
}

/** Proofs the outbox made at send time in the window: excluded from the member's own request limit. */
export async function systemRefreshCount(accountId: string, windowSeconds: number): Promise<number> {
  const rows = await query<{ n: number }>(`SELECT count(*)::int n FROM uss.audit_logs l JOIN uss.email_verification_tokens v ON v.id=l.entity_id
    WHERE l.action=$2 AND l.entity_type='email_verification_token' AND l.actor_account_id IS NULL AND v.account_id=$1 AND v.purpose='verify_email'
      AND v.created_at>clock_timestamp()-make_interval(secs=>$3)`, [accountId, SYSTEM_REFRESH_ACTION, windowSeconds]);
  return rows[0]?.n ?? 0;
}

/** intentPath (P0b): the account's selected run, so a link regenerated here still leads back to it. */
export interface DrainDelivery { provider: EmailProvider; from: string; baseUrl: string; ttlSeconds: number; intentPath?: (accountId: string) => Promise<string | undefined> }
export interface DrainReport { scanned: number; sent: number; deferred: number; failed: number; skipped: number; quotaStop: boolean }
/**
 * Sends waiting verification emails. The link is made at send time: right before the send, the account's live
 * verification proof is invalidated and a new one is stored (proofs are immutable), so a waiting email never carries
 * an expired link and any older link stops working. Rows that the immediate (signup) path may still be sending are
 * left alone.
 */
export async function drainVerificationEmails(delivery: DrainDelivery, limit: number): Promise<DrainReport> {
  const report: DrainReport = { scanned: 0, sent: 0, deferred: 0, failed: 0, skipped: 0, quotaStop: false };
  if (limit <= 0) return report;
  const due = await query<{ id: string }>(`SELECT d.id FROM uss.notification_deliveries d
    WHERE d.notification_type=$1 AND d.schema_version=0 AND d.status='queued' AND d.cancelled_at IS NULL
      AND d.queued_at>clock_timestamp()-interval '7 days'
      AND ((d.next_attempt_at IS NOT NULL AND d.next_attempt_at<=clock_timestamp()) OR (d.next_attempt_at IS NULL AND d.queued_at<clock_timestamp()-interval '2 minutes'))
    ORDER BY COALESCE(d.next_attempt_at,d.queued_at),d.id LIMIT $2`, [VERIFICATION_TYPE, limit]);
  report.scanned = due.length;
  for (const { id } of due) {
    const claimed = (await query<{ account_id: string; recipient: string; idempotency_key: string; attempt_count: number; claim_id: string }>(`UPDATE uss.notification_deliveries
        SET status='sending',provider=$2,attempt_count=attempt_count+1,claimed_at=clock_timestamp(),claim_id=gen_random_uuid(),
            first_attempt_at=COALESCE(first_attempt_at,clock_timestamp()),next_attempt_at=NULL
        WHERE id=$1 AND status='queued' AND cancelled_at IS NULL RETURNING account_id,recipient,idempotency_key,attempt_count,claim_id`, [id, delivery.provider.name]))[0];
    if (!claimed) { report.skipped++; continue; }
    const token = createVerificationProof();
    const refreshed = await refreshVerificationProof(claimed.account_id, claimed.recipient, hashVerificationProof(token), delivery.ttlSeconds, id);
    if (!refreshed) {
      // Account activated, closed or re-addressed, or a newer email replaced this one: nothing to send.
      await query(`UPDATE uss.notification_deliveries SET status='failed',failed_at=clock_timestamp(),retryable=false,cancelled_at=clock_timestamp(),
          last_error_code='NOTIFICATION_SUPERSEDED' WHERE id=$1 AND claim_id=$2`, [id, claimed.claim_id]);
      report.skipped++; continue;
    }
    let result: ProviderResult;
    try {
      result = await delivery.provider.send({ ...verificationEmail(verificationUrl(delivery.baseUrl, token, await delivery.intentPath?.(claimed.account_id)), delivery.ttlSeconds / 60),
        to: claimed.recipient, from: delivery.from, idempotencyKey: `${claimed.idempotency_key}/attempt-${claimed.attempt_count}` });
    } catch { result = { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: true }; }
    if (result.ok && /^[A-Za-z0-9_-]{1,200}$/.test(result.messageId)) {
      await query(`UPDATE uss.notification_deliveries SET status='sent',provider_message_id=$3,sent_at=clock_timestamp(),last_error_code=NULL,last_error_summary=NULL
          WHERE id=$1 AND claim_id=$2 AND status='sending'`, [id, claimed.claim_id, result.messageId]);
      report.sent++; continue;
    }
    if (!result.ok && result.deferred) {
      await deferDelivery(id, deferSeconds(result));
      report.deferred++; report.quotaStop = true;
      logEvent("warn", "email.outbox_deferred", { deliveryId: id, notificationType: VERIFICATION_TYPE, retryAfterSeconds: deferSeconds(result) });
      break; // The provider said "not now": stop this run instead of hitting the limit again.
    }
    const retry = !result.ok && result.retryable === true && claimed.attempt_count < 3;
    await query(`UPDATE uss.notification_deliveries SET status=CASE WHEN $3 THEN 'queued' ELSE 'failed' END,claim_id=NULL,
        next_attempt_at=CASE WHEN $3 THEN clock_timestamp()+interval '5 minutes' END,failed_at=CASE WHEN $3 THEN NULL ELSE clock_timestamp() END,
        retryable=$3,last_error_code=$4,last_error_summary=CASE WHEN $3 THEN NULL ELSE 'Verification email send did not complete.' END
      WHERE id=$1 AND claim_id=$2 AND status='sending'`, [id, claimed.claim_id, retry, result.ok ? "EMAIL_DELIVERY_FAILED" : result.code]);
    if (retry) report.deferred++; else report.failed++;
  }
  return report;
}

export const SYSTEM_REFRESH_ACTION = "account.verification_refreshed";
/**
 * One transaction, same lock order as issuance (account row first): only a still-pending account whose address is
 * unchanged gets a new proof; every older outstanding proof is invalidated first. The new proof is recorded in the
 * audit log as a system refresh, so it never counts against the member's own 3-per-24h limit.
 */
async function refreshVerificationProof(accountId: string, recipient: string, tokenHash: string, ttlSeconds: number, deliveryId: string): Promise<boolean> {
  const sql = getSql();
  const pending = `SELECT id FROM uss.accounts WHERE id=$1 AND status='pending_verification' AND lower(email::text)=lower($2)`;
  const results = await sql.transaction([
    sql.query(`${pending} FOR UPDATE`, [accountId, recipient]),
    sql.query(`UPDATE uss.email_verification_tokens SET invalidated_at=clock_timestamp()
      WHERE account_id=$1 AND purpose='verify_email' AND consumed_at IS NULL AND invalidated_at IS NULL AND EXISTS(${pending})`, [accountId, recipient]),
    sql.query(`WITH proof AS (INSERT INTO uss.email_verification_tokens(account_id,token_hash,email_hash,created_at,expires_at)
        SELECT a.id,$3,encode(sha256(convert_to(lower(a.email::text),'UTF8')),'hex'),clock_timestamp(),clock_timestamp()+make_interval(secs=>$4)
        FROM uss.accounts a WHERE a.id IN (${pending}) RETURNING id)
      INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT NULL,'${SYSTEM_REFRESH_ACTION}','email_verification_token',proof.id,jsonb_build_object('initiator','system','deliveryId',$5::text) FROM proof
      RETURNING entity_id`, [accountId, recipient, tokenHash, ttlSeconds, deliveryId]),
  ], { isolationLevel: "ReadCommitted" });
  return ((results[2] as unknown[]) ?? []).length > 0;
}

/** After a successful send, try a couple of waiting verification emails in the background (never blocks the member). */
export function scheduleOpportunisticDrain(run: () => Promise<unknown>): void {
  import("next/server").then(({ after }) => after(async () => {
    try { await run(); } catch (error) { logEvent("error", "email.outbox_opportunistic_failed", { cause: error }); }
  })).catch(() => undefined);
}

export interface OutboxSummary { queued: number; deferred: number; sentToday: number; failed: number; dailyLimit: number; remainingToday: number; verificationOverdue: number }
/** Admin "Needs attention": counts only. Overdue = a verification email waiting longer than 20 hours (promise: 24). */
export async function readOutboxSummary(): Promise<OutboxSummary> {
  const rows = await query<{ queued: number; deferred: number; failed: number; overdue: number }>(`SELECT
      count(*) FILTER (WHERE status IN ('queued','sending') AND COALESCE(last_error_code,'')<>$1)::int queued,
      count(*) FILTER (WHERE status='queued' AND last_error_code=$1)::int deferred,
      count(*) FILTER (WHERE status='failed' AND NOT retryable AND failed_at>clock_timestamp()-interval '7 days')::int failed,
      count(*) FILTER (WHERE notification_type=$2 AND status IN ('queued','sending') AND queued_at<clock_timestamp()-make_interval(hours=>$3))::int overdue
    FROM uss.notification_deliveries
    WHERE cancelled_at IS NULL AND (status IN ('queued','sending') OR failed_at>clock_timestamp()-interval '7 days')
      AND queued_at>clock_timestamp()-interval '7 days'`, [DEFERRED_CODE, VERIFICATION_TYPE, VERIFICATION_POLICY.overdueHours]);
  const budget = await readBudget();
  const row = rows[0] ?? { queued: 0, deferred: 0, failed: 0, overdue: 0 };
  return { queued: row.queued, deferred: row.deferred, failed: row.failed, verificationOverdue: row.overdue, sentToday: budget.used, dailyLimit: budget.dailyLimit, remainingToday: budget.remaining };
}

/**
 * True while verification emails are being held (the provider refused for quota and the wait is not over). The
 * signup screen for an already-registered email shows the same "on its way" or "sent" message a new signup would
 * get right now, so the result never reveals whether an address has an account.
 */
export async function outboxIsHolding(): Promise<boolean> {
  const rows = await query<{ holding: boolean }>(`SELECT EXISTS(SELECT 1 FROM uss.notification_deliveries
      WHERE notification_type=$1 AND status='queued' AND cancelled_at IS NULL AND last_error_code=$2 AND next_attempt_at>clock_timestamp()) holding`,
    [VERIFICATION_TYPE, DEFERRED_CODE]);
  return rows[0]?.holding === true;
}
