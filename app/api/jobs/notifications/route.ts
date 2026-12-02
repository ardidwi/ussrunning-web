import { authorizeJobRequest } from "@/lib/notifications/job-auth";
import { runNotificationJob } from "@/lib/notifications/notification-job";
import { logEvent } from "@/lib/observability/logger";
import { requestIdFrom, RESPONSE_REQUEST_ID_HEADER } from "@/lib/observability/request-context";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const baseHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/**
 * D2.6 notification delivery job, invoked by Vercel Cron (GET, every 5 minutes; see vercel.json).
 * Authentication happens before any database or provider access; a rejected request has no side effects.
 * D5.3: every run logs one structured line (counts and duration only) with the request correlation id.
 */
async function handle(request: Request) {
  const requestId = requestIdFrom(request.headers);
  const headers = { ...baseHeaders, [RESPONSE_REQUEST_ID_HEADER]: requestId };
  const auth = authorizeJobRequest(request.headers.get("authorization"));
  if (auth === "NOT_CONFIGURED") {
    logEvent("error", "notification.job_rejected", { code: "JOB_NOT_CONFIGURED" }, requestId);
    return Response.json({ ok: false, code: "JOB_NOT_CONFIGURED" }, { status: 503, headers });
  }
  if (auth !== "AUTHORIZED") {
    logEvent("warn", "notification.job_rejected", { code: "UNAUTHORIZED" }, requestId);
    return Response.json({ ok: false, code: "UNAUTHORIZED" }, { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } });
  }
  const started = Date.now();
  try {
    const report = await runNotificationJob();
    const status = report.code === "NOTIFICATION_PROVIDER_UNAVAILABLE" ? 503 : 200;
    logEvent(status === 200 ? "info" : "error", status === 200 ? "notification.job_completed" : "notification.job_failed", { ...report, durationMs: Date.now() - started }, requestId);
    return Response.json({ ok: status === 200, ...report }, { status, headers });
  } catch (error) {
    logEvent("error", "notification.job_failed", { code: "NOTIFICATION_JOB_FAILED", durationMs: Date.now() - started, cause: error }, requestId);
    return Response.json({ ok: false, code: "NOTIFICATION_JOB_FAILED" }, { status: 500, headers });
  }
}

export const GET = handle;
export const POST = handle;
