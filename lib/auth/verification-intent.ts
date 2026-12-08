import "server-only";
import { query } from "@/lib/db";
import { PUBLIC_EVENT_STATES } from "@/lib/events/event-policy";
import { eventReturnPath } from "./return-path";

/**
 * Selected-run continuation through activation (P0b). When a member signs up from a run page, the run is recorded as
 * an append-only audit row holding the event id only (no URL, no free text). Every activation link built for that
 * account - the first send, a Resend click, or a link the outbox regenerates at send time - resolves it back to the
 * run's current public path. Navigation intent only: it never selects an account and never reserves a place.
 * Stored as an audit row because outbox rows are immutable after insert (identity guard) and no migration is needed.
 */
export const VERIFICATION_INTENT_ACTION = "account.verification_intent";
/** Intent older than the outbox's own retry horizon is ignored. */
const INTENT_MAX_AGE_DAYS = 7;
const SLUG_FROM_PATH = /^\/runs\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** Records the run when `returnTo` is a canonical public run path; otherwise does nothing. Never throws. */
export async function recordVerificationIntent(accountId: string, returnTo: unknown): Promise<void> {
  const path = eventReturnPath(returnTo);
  const slug = path?.match(SLUG_FROM_PATH)?.[1];
  if (!slug) return;
  try {
    await query(
      `INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
       SELECT $1::uuid,$2,'account',$1::uuid,jsonb_build_object('eventId',e.id)
       FROM uss.events e
       WHERE e.slug=$3 AND e.visibility='public' AND e.status=ANY($4::text[]) AND e.archived_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM uss.audit_logs l WHERE l.entity_id=$1::uuid AND l.action=$2
           AND l.change_summary->>'eventId'=e.id::text
           AND l.created_at=(SELECT max(created_at) FROM uss.audit_logs m WHERE m.entity_id=$1::uuid AND m.action=$2))`,
      [accountId, VERIFICATION_INTENT_ACTION, slug, PUBLIC_EVENT_STATES]);
  } catch {
    // Navigation intent is best-effort: a failure here must never block the activation email itself.
  }
}

/** The latest recorded run for this account, as its current public path, if it is still publicly visible. */
export async function verificationIntentPath(accountId: string): Promise<string | undefined> {
  try {
    const rows = await query<{ slug: string }>(
      `SELECT e.slug FROM uss.audit_logs l JOIN uss.events e ON e.id::text=l.change_summary->>'eventId'
       WHERE l.entity_id=$1::uuid AND l.action=$2 AND l.created_at > now()-make_interval(days=>$3)
         AND e.visibility='public' AND e.status=ANY($4::text[]) AND e.archived_at IS NULL
       ORDER BY l.created_at DESC LIMIT 1`,
      [accountId, VERIFICATION_INTENT_ACTION, INTENT_MAX_AGE_DAYS, PUBLIC_EVENT_STATES]);
    return eventReturnPath(rows[0] ? "/runs/" + rows[0].slug : undefined);
  } catch {
    return undefined;
  }
}
