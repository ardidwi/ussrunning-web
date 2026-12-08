"use server";

import { subscribeToNewsletter } from "@/lib/newsletter/newsletter-service";
import { logEvent } from "@/lib/observability/logger";
import { currentRequestContext } from "@/lib/observability/request-context";
import { assessSubmission } from "@/lib/security/bot-protection";
import { enforceRateLimits } from "@/lib/security/rate-limit";

/**
 * Footer opt-in. Throws on rejected input so the form shows failure instead of a false confirmation.
 * D5.1: honeypot/minimum-time signals end silently (bots learn nothing), then durable per-client and
 * per-email limits apply before any write. Limits fail closed: the write needs the same database.
 */
export async function subscribeNewsletter(formData: FormData) {
  const context = await currentRequestContext();
  // A scripted call can send any argument shape; only the real form's FormData is processed. Anything else
  // ends silently like a bot rejection instead of crashing into a 500.
  if (!(formData instanceof FormData)) {
    logEvent("info", "security.bot_rejected", { action: "newsletter", signal: "malformed" }, context.requestId);
    return;
  }
  const assessment = await assessSubmission(formData, "newsletter", context.clientKey);
  if (!assessment.human) {
    logEvent("info", "security.bot_rejected", { action: "newsletter", signal: assessment.signal }, context.requestId);
    return;
  }
  const email = formData.get("email");
  const decision = await enforceRateLimits([
    { scope: "newsletter.network", client: context.clientKey },
    ...(typeof email === "string" && email.trim() ? [{ scope: "newsletter.account" as const, identity: email }] : []),
  ], context.requestId);
  if (!decision.allowed) throw new Error(decision.reason === "limited" ? "RATE_LIMITED" : "NEWSLETTER_UNAVAILABLE");
  const result = await subscribeToNewsletter({
    email,
    consent: formData.get("consent") === "on",
  });
  if (!result.ok) throw new Error(result.code);
}
