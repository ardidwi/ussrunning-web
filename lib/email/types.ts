export type VerificationCode = "VERIFICATION_SUCCESS" | "VERIFICATION_INVALID" | "VERIFICATION_EXPIRED" | "VERIFICATION_ALREADY_USED" | "VERIFICATION_ISSUED" | "VERIFICATION_QUEUED" | "VERIFICATION_RESEND_COOLDOWN" | "VERIFICATION_RATE_LIMITED" | "ACCOUNT_ALREADY_ACTIVE" | "ACCOUNT_SUSPENDED" | "ACCOUNT_DEACTIVATED" | "ACCOUNT_NOT_PROVISIONED" | "UNAUTHENTICATED" | "EMAIL_NOT_CONFIGURED" | "EMAIL_DELIVERY_FAILED" | "EMAIL_DELIVERY_UNCERTAIN" | "VERIFICATION_UNAVAILABLE";
export type VerificationResult = { ok: boolean; code: VerificationCode; retryAfterSeconds?: number };
export type DeliveryResult = { ok: true; code: "EMAIL_SENT" } | { ok: false; code: "EMAIL_DELIVERY_FAILED" | "EMAIL_DELIVERY_UNCERTAIN" | "EMAIL_DEFERRED" };
export interface EmailContent { subject: string; html: string; text: string }
export interface EmailMessage extends EmailContent { to: string; from: string; idempotencyKey: string }
/**
 * `deferred`: the provider did not accept the message for a temporary reason (quota, rate limit, 5xx). The outbox
 * keeps the email and tries again at `retryAfterSeconds` (or later); it is never dropped and never counts as an attempt.
 */
export type ProviderResult = { ok: true; messageId: string } | { ok: false; code: "EMAIL_DELIVERY_FAILED" | "EMAIL_PROVIDER_TIMEOUT"; retryable?: boolean; deferred?: boolean; retryAfterSeconds?: number };
export interface EmailProvider { readonly name: string; readonly idempotencyRetentionSeconds?: number; send(message: EmailMessage): Promise<ProviderResult> }
