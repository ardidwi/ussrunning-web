import "server-only";
import { Resend } from "resend";
import type { EmailMessage, EmailProvider, ProviderResult } from "../types";
/** Not accepted for a temporary reason: keep the email in the outbox and try again later (never dropped). */
const DEFERRABLE = new Set(["daily_quota_exceeded", "monthly_quota_exceeded", "rate_limit_exceeded", "application_error", "internal_server_error"]);
const RETRYABLE = new Set(["rate_limit_exceeded", "application_error", "internal_server_error", "api_error", "concurrent_idempotent_requests"]);
/** Resend sends `retry-after` (seconds) and `ratelimit-reset` (seconds until the window resets). Otherwise one hour. */
export function deferSecondsFromHeaders(headers: Record<string, string> | null | undefined): number {
  const read = (name: string) => {
    const raw = headers ? Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1] : undefined;
    return raw !== undefined && /^\d{1,6}$/.test(raw.trim()) ? Number(raw.trim()) : undefined;
  };
  const seconds = read("retry-after") ?? read("ratelimit-reset");
  return seconds === undefined ? 3600 : Math.min(86400, Math.max(60, seconds));
}
/** SDK 6.13.0 is pinned: patched dependencies and no automatic raw provider-error logging. */
export function createResendProvider(apiKey: string, timeoutMs: number): EmailProvider {
  const client = new Resend(apiKey);
  return { name: "resend", idempotencyRetentionSeconds: 86400, async send(message: EmailMessage): Promise<ProviderResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const request = client.emails.send({ from: message.from, to: message.to, subject: message.subject, html: message.html, text: message.text }, { idempotencyKey: message.idempotencyKey }).then(result => {
        // Never forward/log arbitrary provider messages, headers or payloads.
        if (result.error) {
          const name = result.error.name || "";
          const status = typeof result.error.statusCode === "number" ? result.error.statusCode : 0;
          if (DEFERRABLE.has(name) || status === 429 || status >= 500)
            return { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: true, deferred: true, retryAfterSeconds: deferSecondsFromHeaders(result.headers) } as const;
          return { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: RETRYABLE.has(name) } as const;
        }
        if (!result.data?.id || !/^[A-Za-z0-9_-]{1,200}$/.test(result.data.id)) return { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: false } as const;
        return { ok: true, messageId: result.data.id } as const;
      }, () => ({ ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: true } as const));
      const timeout = new Promise<ProviderResult>(resolve => { timer = setTimeout(() => resolve({ ok: false, code: "EMAIL_PROVIDER_TIMEOUT", retryable: true }), timeoutMs); });
      // SDK has no typed abort option. Timeout is ambiguous acceptance; keep proof valid.
      return await Promise.race([request, timeout]);
    } catch { return { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: true }; }
    finally { if (timer) clearTimeout(timer); }
  } };
}
