import "server-only";
import { query } from "@/lib/db";

/** 037: why the app ended a provider session ("sign out all devices", or a suspend/deactivate/reactivate). */
export type SessionEnd = "signed_out_all" | "status_change";
/** Allowance for clock difference between Neon Auth (session start) and the database (cutoff). */
export const SESSION_CUTOFF_TOLERANCE_MS = 5_000;

export function sessionEndedBy(cutoff: { validAfter: string | Date; reason: SessionEnd } | null, sessionStartedAt: string | null): SessionEnd | null {
  if (!cutoff) return null;
  const started = sessionStartedAt ? Date.parse(sessionStartedAt) : Number.NaN;
  if (Number.isFinite(started) && started >= new Date(cutoff.validAfter).getTime() - SESSION_CUTOFF_TOLERANCE_MS) return null;
  return cutoff.reason;
}

/** Reads the account's session cutoff by provider id. A session without a start time is treated as ended. */
export async function readSessionEnd(providerUserId: string, sessionStartedAt: string | null): Promise<SessionEnd | null> {
  const [row] = await query<{ valid_after: string | Date; reason: "sign_out_all" | "status_change" }>(
    `SELECT e.valid_after, e.reason FROM uss.account_session_epochs e
      JOIN uss.accounts a ON a.id = e.account_id WHERE a.auth_provider_user_id = $1`, [providerUserId]);
  return sessionEndedBy(row ? { validAfter: row.valid_after, reason: row.reason === "sign_out_all" ? "signed_out_all" : "status_change" } : null, sessionStartedAt);
}
