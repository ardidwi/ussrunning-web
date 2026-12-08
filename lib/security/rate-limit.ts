import "server-only";
import { query } from "@/lib/db";
import { logEvent } from "@/lib/observability/logger";
import { recordSecurityDenial, type SecurityDenial } from "./security-audit";
import { subjectHash, type ClientKey } from "./client-key";

/**
 * Durable rate limiting (D5.1). The authority is uss.consume_rate_limit (migration 029) in the shared
 * PostgreSQL database, so limits hold across every serverless instance and cold start. There is no
 * process-local counter.
 *
 * Failure behaviour is chosen per policy:
 * - "closed": a limiter error denies the request (AUTH_UNAVAILABLE / RATE_LIMITED style response).
 *   Used where the protected operation needs the same database anyway, so failing closed costs no
 *   extra availability, and where abuse is costly (credential stuffing, email bombing, storage reads).
 * - "open": a limiter error allows the request and logs security.rate_limit_unavailable. Used only for
 *   the Neon Auth pass-through route, whose real work happens at the provider (which applies its own
 *   limits) and which must keep working during a database incident.
 *
 * Network subjects use the trusted platform client key (lib/security/client-key.ts). Off Vercel every
 * caller shares the coarse bucket, which therefore gets a higher ceiling (coarseLimit).
 *
 * Existing quotas are NOT re-implemented here and must not be double counted: the 009 verification
 * cooldown and per-account window, the audit-derived 30/minute members.lookup quota (barcode + manual
 * Member ID), the media upload request quota and the 6/hour avatar quota.
 */
export type FailureMode = "closed" | "open";
export type RateLimitPolicy = Readonly<{ limit: number; coarseLimit?: number; windowSeconds: number; failure: FailureMode }>;

export const RATE_LIMIT_POLICIES = {
  // Per client network; the per-email buckets slow distributed guessing against one account without
  // revealing whether it exists (the same limit applies to unknown emails).
  "auth.login.network": { limit: 30, coarseLimit: 600, windowSeconds: 600, failure: "closed" },
  "auth.login.account": { limit: 10, windowSeconds: 900, failure: "closed" },
  // Security hardening Phase 2: sign-up is limited per network, per email domain and per address. Shared
  // mailbox providers get a wider domain bucket than any other domain (a burst on one small or throwaway domain
  // is the abuse signal); the per-address bucket also slows repeated attempts on one email.
  "auth.register.network": { limit: 5, coarseLimit: 100, windowSeconds: 3600, failure: "closed" },
  "auth.register.domain": { limit: 5, windowSeconds: 3600, failure: "closed" },
  "auth.register.domain.common": { limit: 60, windowSeconds: 3600, failure: "closed" },
  "auth.register.account": { limit: 3, windowSeconds: 86400, failure: "closed" },
  "auth.forgot.network": { limit: 10, coarseLimit: 200, windowSeconds: 900, failure: "closed" },
  "auth.forgot.account": { limit: 3, windowSeconds: 3600, failure: "closed" },
  "auth.reset.network": { limit: 10, coarseLimit: 200, windowSeconds: 900, failure: "closed" },
  // Layered on top of (never replacing) the 009 per-account cooldown and window quota.
  "auth.resend.network": { limit: 10, coarseLimit: 200, windowSeconds: 3600, failure: "closed" },
  "auth.provider.network": { limit: 60, coarseLimit: 1000, windowSeconds: 600, failure: "open" },
  "newsletter.network": { limit: 10, coarseLimit: 300, windowSeconds: 3600, failure: "closed" },
  "newsletter.account": { limit: 3, windowSeconds: 86400, failure: "closed" },
  // Finalize re-reads the stored object; requestMediaUpload keeps its audit-derived quota.
  "media.finalize.account": { limit: 60, windowSeconds: 600, failure: "closed" },
} as const satisfies Record<string, RateLimitPolicy>;
export type RateLimitScope = keyof typeof RATE_LIMIT_POLICIES;

export type RateLimitCheck = Readonly<{ scope: RateLimitScope; client: ClientKey } | { scope: RateLimitScope; identity: string }>;
export type RateLimitDecision =
  | Readonly<{ allowed: true }>
  | Readonly<{ allowed: false; reason: "limited" | "unavailable"; scope: RateLimitScope; retryAfterSeconds: number }>;

export type RateLimitStore = (scope: string, subject: string, limit: number, windowSeconds: number) =>
  Promise<{ allowed: boolean; retryAfterSeconds: number }>;

export const databaseRateLimitStore: RateLimitStore = async (scope, subject, limit, windowSeconds) => {
  const [row] = await query<{ allowed: boolean; retry_after_seconds: number }>(
    "SELECT allowed,retry_after_seconds FROM uss.consume_rate_limit($1,$2,$3,$4)", [scope, subject, limit, windowSeconds]);
  if (!row || typeof row.allowed !== "boolean") throw new Error("RATE_LIMIT_NO_RESULT");
  return { allowed: row.allowed, retryAfterSeconds: Number(row.retry_after_seconds) || 0 };
};

/** Normalized identity subject (email/account id); hashed, never stored raw. */
export function identitySubject(scope: RateLimitScope, value: string) {
  return subjectHash("identity:" + scope, value.trim().toLowerCase());
}

/**
 * Consumes each check in order and stops at the first denial. Never throws. Returns a generic
 * decision only: callers map it to an existing public code and must not reveal which bucket fired.
 */
export async function enforceRateLimits(checks: readonly RateLimitCheck[], requestId?: string | null, store: RateLimitStore = databaseRateLimitStore,
  audit: (denial: SecurityDenial) => Promise<unknown> = recordSecurityDenial): Promise<RateLimitDecision> {
  for (const check of checks) {
    const policy: RateLimitPolicy = RATE_LIMIT_POLICIES[check.scope];
    if (!policy) return { allowed: false, reason: "unavailable", scope: check.scope, retryAfterSeconds: 60 };
    const coarse = "client" in check && check.client.kind === "coarse";
    const subject = "client" in check ? check.client.hash : identitySubject(check.scope, check.identity);
    const limit = coarse ? policy.coarseLimit ?? policy.limit : policy.limit;
    try {
      const result = await store(check.scope, subject, limit, policy.windowSeconds);
      if (!result.allowed) {
        const retryAfterSeconds = Math.min(86400, Math.max(1, Math.ceil(result.retryAfterSeconds)));
        logEvent("warn", "security.rate_limited", { scope: check.scope, subjectKind: "client" in check ? check.client.kind : "identity", retryAfterSeconds }, requestId);
        await audit({ kind: "rate_limited", status: 429, scope: check.scope, code: "RATE_LIMITED", ...(requestId ? { requestId } : {}) });
        return { allowed: false, reason: "limited", scope: check.scope, retryAfterSeconds };
      }
    } catch (error) {
      logEvent("error", "security.rate_limit_unavailable", { scope: check.scope, failure: policy.failure, cause: error }, requestId);
      if (policy.failure === "closed") return { allowed: false, reason: "unavailable", scope: check.scope, retryAfterSeconds: 60 };
    }
  }
  return { allowed: true };
}
