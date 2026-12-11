import { redactLogValue } from "./redact";

/**
 * Structured server logging (D5.3). One JSON object per line on stdout/stderr, which Vercel runtime
 * logs (and any log drain configured later) index as fields. Event names are code-owned; context is
 * bounded and always passes through the redaction layer. No log line contains a raw request header,
 * body, provider payload or exception message.
 *
 * Provider acceptance vs delivery: `email.provider_accepted` means Resend returned a message id for
 * the request. It never means the message reached an inbox; delivery is only evidenced by provider
 * delivery events (not wired - see docs/HARDENING-OPERATIONS.md) and the owner inbox acceptance test.
 */
export type LogLevel = "info" | "warn" | "error";
export type LogEvent =
  | "auth.failure"
  | "auth.unmapped_code"
  | "auth.flow_exception"
  | "auth.register_outcome"
  | "security.rate_limited"
  | "security.rate_limit_unavailable"
  | "security.bot_rejected"
  | "security.bot_unavailable"
  | "security.turnstile_misconfigured"
  | "security.disposable_signup_blocked"
  | "security.denial_audit_unavailable"
  | "email.verification"
  | "email.provider_accepted"
  | "email.provider_rejected"
  | "email.provider_timeout"
  | "email.outbox_deferred"
  | "email.outbox_opportunistic_failed"
  | "email.delivery_state_uncertain"
  | "notification.job_completed"
  | "notification.job_failed"
  | "notification.job_rejected"
  | "retention.job_completed"
  | "retention.job_failed"
  | "retention.job_rejected"
  | "notification.delivery_step_failed"
  | "storage.failure"
  | "scanner.failure"
  | "identity.failure"
  | "data_rights.failure"
  | "admin.metric_unavailable"
  | "db.connectivity_failure";

export type LogSink = (line: string, level: LogLevel) => void;

const consoleSink: LogSink = (line, level) => {
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
};
let sink: LogSink = consoleSink;

/** Test seam: capture lines. Returns a restore function. */
export function setLogSink(next: LogSink): () => void {
  const previous = sink;
  sink = next;
  return () => { sink = previous; };
}

const REQUEST_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:gen|vercel):[A-Za-z0-9:_-]{8,128})$/;

/** Never throws: logging failures must not change the outcome of the operation being logged. */
export function logEvent(level: LogLevel, event: LogEvent, context: Record<string, unknown> = {}, requestId?: string | null): void {
  try {
    const fields = redactLogValue(context) as Record<string, unknown>;
    const { ts: _ts, level: _level, event: _event, requestId: _requestId, ...rest } = fields ?? {};
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      event,
      ...(requestId && REQUEST_ID.test(requestId) ? { requestId } : {}),
      ...rest,
    });
    sink(line, level);
  } catch {
    /* Swallowed by design: never let observability break a request. */
  }
}
