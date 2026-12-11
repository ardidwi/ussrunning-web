import { authorizeJobRequest } from "@/lib/notifications/job-auth";
import { logEvent } from "@/lib/observability/logger";
import { requestIdFrom, RESPONSE_REQUEST_ID_HEADER } from "@/lib/observability/request-context";
import { retentionJobRunId, runEventCrewRetention } from "@/lib/retention/event-crew-retention";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const baseHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/**
 * 036: 12-month Event Crew retention, invoked daily by Vercel Cron (see vercel.json). Same CRON_SECRET check
 * as the notification job, before any database access. Report-only until RETENTION_DELETES_FROM. Each run
 * leaves one summary audit row (counts, cutoff, job run id) and one structured log line.
 * Deletes only ended Event Crew assignments and their crew audit rows older than 12 months.
 */
async function handle(request: Request) {
  const requestId = requestIdFrom(request.headers);
  const headers = { ...baseHeaders, [RESPONSE_REQUEST_ID_HEADER]: requestId };
  const auth = authorizeJobRequest(request.headers.get("authorization"));
  if (auth === "NOT_CONFIGURED") {
    logEvent("error", "retention.job_rejected", { code: "JOB_NOT_CONFIGURED" }, requestId);
    return Response.json({ ok: false, code: "JOB_NOT_CONFIGURED" }, { status: 503, headers });
  }
  if (auth !== "AUTHORIZED") {
    logEvent("warn", "retention.job_rejected", { code: "UNAUTHORIZED" }, requestId);
    return Response.json({ ok: false, code: "UNAUTHORIZED" }, { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } });
  }
  const started = Date.now();
  try {
    const report = await runEventCrewRetention(retentionJobRunId(process.env.VERCEL_DEPLOYMENT_ID, requestId));
    logEvent("info", "retention.job_completed", { ...report, durationMs: Date.now() - started }, requestId);
    return Response.json({ ok: true, ...report }, { headers });
  } catch (error) {
    logEvent("error", "retention.job_failed", { code: "RETENTION_JOB_FAILED", durationMs: Date.now() - started, cause: error }, requestId);
    return Response.json({ ok: false, code: "RETENTION_JOB_FAILED" }, { status: 500, headers });
  }
}

export const GET = handle;
export const POST = handle;
