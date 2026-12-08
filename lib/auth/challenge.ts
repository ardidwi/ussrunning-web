import "server-only";
import type { AuthOperation } from "./contract";
import type { BotVerdict } from "@/lib/security/bot-protection";
import { subjectHash, type ClientKey } from "@/lib/security/client-key";
import { databaseRateLimitStore, type RateLimitStore } from "@/lib/security/rate-limit";
import { logEvent } from "@/lib/observability/logger";
import { turnstileConfig, verifyTurnstileToken, type TurnstileAction, type TurnstileConfig } from "@/lib/security/turnstile";

/**
 * When an auth form needs a human check (Turnstile), and whether the submitted token passes.
 *
 * - Sign-up: always, while Turnstile is on.
 * - Sign-in, forgot and reset: only once the challenge counters below are over their threshold. The counters
 *   count attempts (the runtime role can consume a bucket but not read one, so "failures only" would need a new
 *   read-only database function; see docs/security/OWASP-REVIEW-2026-12.md F2). They are keyed the same way for
 *   known and unknown emails, so the challenge never reveals whether an account exists.
 * - Off or misconfigured: never required and no counter is touched.
 * A counter or provider error while a challenge is required fails closed ("failed").
 */
export type ChallengeOutcome = "not_required" | "passed" | "required" | "failed";

type Threshold = Readonly<{ scope: string; limit: number; windowSeconds: number; subject: "network" | "email" }>;
export const CHALLENGE_THRESHOLDS: Readonly<Partial<Record<AuthOperation, readonly Threshold[]>>> = {
  login: [
    { scope: "auth.login.challenge.account", limit: 3, windowSeconds: 900, subject: "email" },
    { scope: "auth.login.challenge.network", limit: 10, windowSeconds: 900, subject: "network" },
  ],
  forgot: [
    { scope: "auth.forgot.challenge.account", limit: 3, windowSeconds: 900, subject: "email" },
    { scope: "auth.forgot.challenge.network", limit: 10, windowSeconds: 900, subject: "network" },
  ],
  reset: [{ scope: "auth.reset.challenge.network", limit: 10, windowSeconds: 900, subject: "network" }],
};

export type ChallengeDependencies = Readonly<{
  config?: TurnstileConfig;
  store?: RateLimitStore;
  verify?: (input: { token: string | null; action: TurnstileAction }, config: Extract<TurnstileConfig, { state: "on" }>) => Promise<BotVerdict>;
}>;

export async function assessAuthChallenge(
  operation: AuthOperation,
  input: Readonly<{ email?: string; token: string | null; client: ClientKey }>,
  deps: ChallengeDependencies = {},
): Promise<ChallengeOutcome> {
  if (operation !== "register" && !CHALLENGE_THRESHOLDS[operation]) return "not_required";
  const config = deps.config ?? turnstileConfig();
  if (config.state === "misconfigured") { logEvent("error", "security.turnstile_misconfigured", { missing: config.missing }); return "not_required"; }
  if (config.state !== "on") return "not_required";

  if (operation !== "register") {
    const store = deps.store ?? databaseRateLimitStore;
    let over = false;
    try {
      for (const t of CHALLENGE_THRESHOLDS[operation] ?? []) {
        if (t.subject === "email" && !input.email) continue;
        const coarse = t.subject === "network" && input.client.kind === "coarse";
        const subject = t.subject === "network" ? input.client.hash : subjectHash("identity:" + t.scope, input.email!.trim().toLowerCase());
        // Every counter is consumed (no early exit), so the same attempt is counted on each of them.
        const result = await store(t.scope, subject, coarse ? t.limit * 20 : t.limit, t.windowSeconds);
        if (!result.allowed) over = true;
      }
    } catch (error) {
      logEvent("error", "security.rate_limit_unavailable", { scope: operation + ".challenge", failure: "closed", cause: error });
      over = true;
    }
    if (!over) return "not_required";
  }

  if (!input.token) return "required";
  const verdict = await (deps.verify ?? ((i, c) => verifyTurnstileToken(i, c)))({ token: input.token, action: operation as TurnstileAction }, config)
    .catch((): BotVerdict => "unavailable");
  return verdict === "pass" ? "passed" : "failed";
}
