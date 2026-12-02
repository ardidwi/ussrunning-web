import type { ClientKey } from "./client-key";

/**
 * Bot protection seam (D5.1). No external service is provisioned and no environment variable is
 * required: the default verifier is a no-op that reports "skipped". An owner-approved provider
 * (for example Vercel BotID, Cloudflare Turnstile or hCaptcha) is added later by implementing
 * BotVerifier and returning it from configuredBotVerifier(); call sites already pass the token field
 * and handle every verdict.
 *
 * Cheap local signals that need no provider:
 * - honeypot: a visually hidden, aria-hidden, non-tabbable input that humans never fill;
 * - minimum fill time: a client-stamped render time. It is forgeable and only filters naive scripts,
 *   so it is a signal, never an authorization boundary.
 * Rejections are silent (the caller returns its ordinary success shape) so automated clients learn
 * nothing; they are logged as security.bot_rejected without the submitted values.
 */
export type BotVerdict = "pass" | "fail" | "unavailable" | "skipped";
export type BotVerificationInput = Readonly<{ action: string; token: string | null; client: ClientKey }>;
export interface BotVerifier {
  readonly id: string;
  verify(input: BotVerificationInput): Promise<BotVerdict>;
}

export const noopBotVerifier: BotVerifier = { id: "none", async verify() { return "skipped"; } };

/** Single wiring point for a future provider; returns the no-op until an owner selects one. */
export function configuredBotVerifier(): BotVerifier {
  return noopBotVerifier;
}

export const HONEYPOT_FIELD = "website";
export const STARTED_AT_FIELD = "formStartedAt";
export const MIN_FILL_MS = 1500;
const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;

export type FormSignal = "ok" | "honeypot" | "too_fast";

/** Local, provider-free signals for a submitted form. Missing timing data is treated as human. */
export function inspectFormSignals(form: FormData, now = Date.now()): FormSignal {
  const trap = form.get(HONEYPOT_FIELD);
  if (trap !== null && (typeof trap !== "string" || trap.length > 0)) return "honeypot";
  const raw = form.get(STARTED_AT_FIELD);
  if (typeof raw === "string" && /^\d{10,16}$/.test(raw)) {
    const started = Number(raw);
    const elapsed = now - started;
    // Negative/huge values are clock skew or a stale tab: not evidence either way.
    if (elapsed >= 0 && elapsed < MIN_FILL_MS && elapsed <= MAX_FORM_AGE_MS) return "too_fast";
  }
  return "ok";
}

/**
 * Combines local signals with the configured verifier. "unavailable" from a provider fails open so a
 * provider outage never blocks people; "fail" rejects.
 */
export async function assessSubmission(form: FormData, action: string, client: ClientKey, verifier: BotVerifier = configuredBotVerifier(), now = Date.now()): Promise<{ human: boolean; signal: FormSignal | "verifier" }> {
  const signal = inspectFormSignals(form, now);
  if (signal !== "ok") return { human: false, signal };
  const token = form.get("botToken");
  let verdict: BotVerdict;
  try { verdict = await verifier.verify({ action, token: typeof token === "string" && token.length <= 4096 ? token : null, client }); }
  catch { verdict = "unavailable"; }
  return verdict === "fail" ? { human: false, signal: "verifier" } : { human: true, signal: "ok" };
}
