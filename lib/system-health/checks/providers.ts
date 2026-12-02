import { configurationStatus } from "../env-validators.mjs";
import type { ConfigGroup } from "../env-validators.mjs";
import type { HealthCheck, HealthContext, HealthOutcome } from "../types";

/** Config gate shared by provider checks: never "ok" from configuration alone. */
function configGate(group: ConfigGroup, context: HealthContext, label: string): HealthOutcome | null {
  const status = configurationStatus(group, context.env);
  if (status.state === "not_configured") return { state: "not_configured", evidence: "configuration", summary: `${label} is not configured.`, details: status.missing };
  if (status.state === "failing") return { state: "failing", evidence: "configuration", summary: `${label} configuration is invalid.`, details: status.errors };
  return null;
}
const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : null);

export const authenticationCheck: HealthCheck = {
  id: "authentication",
  label: "Authentication provider",
  area: "authentication",
  async run(context) {
    const gate = configGate("auth", context, "Neon Auth");
    if (gate) return gate;
    // Reaching this check requires a valid provider session resolved to an active Super Admin.
    return { state: "ok", evidence: "runtime", summary: "Verified by your current signed-in session through the provider." };
  },
};

export const emailAcceptanceCheck: HealthCheck = {
  id: "email-provider",
  label: "Resend provider acceptance",
  area: "email",
  async run(context) {
    const gate = configGate("email", context, "Transactional email");
    if (gate) return gate;
    const [row] = await context.read<{ accepted: string | null; rejected: string | null; rejected_24h: number }>(
      `SELECT max(sent_at) FILTER (WHERE status='sent' AND provider_message_id IS NOT NULL) AS accepted,
         max(failed_at) FILTER (WHERE status IN ('failed','bounced')) AS rejected,
         count(*) FILTER (WHERE status IN ('failed','bounced') AND failed_at>now()-interval '24 hours')::int AS rejected_24h
       FROM uss.notification_deliveries WHERE provider='resend'`);
    const accepted = iso(row?.accepted), rejected = iso(row?.rejected);
    if (rejected && (!accepted || rejected > accepted)) {
      return { state: "failing", evidence: "records", lastEvidenceAt: rejected, summary: `The most recent send attempt was not accepted (${row?.rejected_24h ?? 0} failure(s) in 24 hours).` };
    }
    if (accepted) return { state: "ok", evidence: "records", lastEvidenceAt: accepted, summary: "The provider accepted the most recent send." };
    return { state: "unknown", evidence: "none", summary: "Configured, but no send has been accepted yet (untested)." };
  },
};

export const emailDeliveryCheck: HealthCheck = {
  id: "email-delivery",
  label: "Actual email delivery",
  area: "email",
  async run(context) {
    const [row] = await context.read<{ delivered: string | null }>(
      "SELECT max(delivered_at) AS delivered FROM uss.notification_deliveries WHERE status='delivered' AND delivered_at IS NOT NULL");
    const delivered = iso(row?.delivered);
    if (delivered) return { state: "ok", evidence: "records", lastEvidenceAt: delivered, summary: "Inbox delivery is confirmed by provider delivery records." };
    // Provider acceptance is not delivery. Without delivery evidence this stays unverified.
    return { state: "unknown", evidence: "none", summary: "Not verified. Inbox delivery needs an owner test inbox check (Phase F)." };
  },
};

export const storageCheck: HealthCheck = {
  id: "storage",
  label: "Media storage",
  area: "storage",
  async run(context) {
    const gate = configGate("storage", context, "Media storage");
    if (gate) return gate;
    const [row] = await context.read<{ last: string | null }>(
      "SELECT max(created_at) AS last FROM uss.media_assets WHERE storage_provider='neon-s3' AND status='active'");
    const last = iso(row?.last);
    if (last) return { state: "ok", evidence: "records", lastEvidenceAt: last, summary: "A file was stored successfully (newest stored upload shown)." };
    return { state: "unknown", evidence: "none", summary: "Configured, but no upload has been stored yet (untested). No test upload is made from this view." };
  },
};

export const schedulerCheck: HealthCheck = {
  id: "scheduler",
  label: "Notification scheduler",
  area: "scheduler",
  async run(context) {
    const gate = configGate("scheduler", context, "The notification job");
    if (gate) return gate;
    const [row] = await context.read<{ backlog: number; last_system: string | null }>(
      `SELECT (SELECT count(*)::int FROM uss.notification_deliveries
          WHERE schema_version=1 AND status='queued' AND cancelled_at IS NULL AND attempt_count=0
            AND COALESCE(next_attempt_at, queued_at) < now()-interval '30 minutes') AS backlog,
        (SELECT max(created_at) FROM uss.audit_logs WHERE actor_account_id IS NULL AND change_summary->>'initiator'='system') AS last_system`);
    const last = iso(row?.last_system);
    if ((row?.backlog ?? 0) > 0) {
      return { state: "failing", evidence: "records", lastEvidenceAt: last, summary: `${row?.backlog} email(s) have waited more than 30 minutes; the job may not be running.` };
    }
    if (last && Date.parse(last) > context.now.getTime() - 86_400_000) {
      return { state: "ok", evidence: "records", lastEvidenceAt: last, summary: "The protected job recorded automated work in the last 24 hours." };
    }
    return { state: "unknown", evidence: "none", lastEvidenceAt: last, summary: "Configured, but no automated job run is recorded recently. Cron activation is an owner step." };
  },
};
