import "server-only";
import { logEvent } from "@/lib/observability/logger";
import type { BotVerdict, BotVerifier } from "./bot-protection";

/**
 * Cloudflare Turnstile for the auth forms (HARDENING-PLAN-2026-12 §1). Off unless the owner turns it on.
 *
 * Owner switch (Vercel Production and Preview), all three are needed:
 *   USS_TURNSTILE_ENABLED = "true"
 *   TURNSTILE_SITE_KEY    = the widget's site key (public; sent to the browser)
 *   TURNSTILE_SECRET_KEY  = the widget's secret key (server only; never logged or sent to the browser)
 * Enabled with a key missing is "misconfigured": the forms keep working without a challenge, every request logs
 * security.turnstile_misconfigured and Settings & health shows it. It never fails silently.
 *
 * Verification is one fetch to the official siteverify endpoint (no SDK): success, hostname, action and
 * challenge age are all checked; a 3 s timeout or any malformed reply is "unavailable", which the caller treats
 * as a failed challenge (fail closed) wherever a challenge is required.
 */
export const TURNSTILE_SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const TURNSTILE_TIMEOUT_MS = 3000;
export const TURNSTILE_MAX_AGE_SECONDS = 300;
export const TURNSTILE_ACTIONS = ["register", "login", "forgot", "reset"] as const;
export type TurnstileAction = (typeof TURNSTILE_ACTIONS)[number];

export type TurnstileConfig =
  | Readonly<{ state: "off" }>
  | Readonly<{ state: "misconfigured"; missing: readonly ("TURNSTILE_SITE_KEY" | "TURNSTILE_SECRET_KEY")[] }>
  | Readonly<{ state: "on"; siteKey: string; secret: string; hostnames: ReadonlySet<string> }>;

const KEY = /^[A-Za-z0-9_-]{8,128}$/;

/** Hostnames a token may be issued for: the app's own host and its www/apex sibling; preview hosts only in preview. */
export function allowedHostnames(env: Record<string, string | undefined> = process.env): Set<string> {
  const hosts = new Set<string>();
  try {
    if (env.APP_BASE_URL) {
      const host = new URL(env.APP_BASE_URL).hostname.toLowerCase();
      hosts.add(host);
      hosts.add(host.startsWith("www.") ? host.slice(4) : "www." + host);
    }
  } catch { /* an invalid APP_BASE_URL allows no production host */ }
  if (env.VERCEL_ENV === "preview") for (const name of [env.VERCEL_URL, env.VERCEL_BRANCH_URL]) if (name && /^[a-z0-9.-]{1,253}$/i.test(name)) hosts.add(name.toLowerCase());
  return hosts;
}

export function turnstileConfig(env: Record<string, string | undefined> = process.env): TurnstileConfig {
  if (env.USS_TURNSTILE_ENABLED !== "true") return { state: "off" };
  const siteKey = env.TURNSTILE_SITE_KEY?.trim() ?? "";
  const secret = env.TURNSTILE_SECRET_KEY?.trim() ?? "";
  const missing = [...(KEY.test(siteKey) ? [] : ["TURNSTILE_SITE_KEY" as const]), ...(KEY.test(secret) ? [] : ["TURNSTILE_SECRET_KEY" as const])];
  if (missing.length) return { state: "misconfigured", missing };
  return { state: "on", siteKey, secret, hostnames: allowedHostnames(env) };
}

/** Public part only, for the browser: the site key when on, otherwise nothing. */
export function publicChallenge(config: TurnstileConfig = turnstileConfig()): { provider: "turnstile"; siteKey: string } | undefined {
  if (config.state === "misconfigured") logEvent("error", "security.turnstile_misconfigured", { missing: config.missing });
  return config.state === "on" ? { provider: "turnstile", siteKey: config.siteKey } : undefined;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export async function verifyTurnstileToken(
  input: Readonly<{ token: string | null; action: TurnstileAction }>,
  config: Extract<TurnstileConfig, { state: "on" }>,
  fetchImpl: Fetch = fetch,
  now: () => number = Date.now,
): Promise<BotVerdict> {
  const token = input.token;
  if (!token || token.length > 2048 || /[\s\x00-\x1f]/.test(token)) return "fail";
  const body = new URLSearchParams({ secret: config.secret, response: token });
  let reply: unknown;
  try {
    const response = await fetchImpl(TURNSTILE_SITEVERIFY, {
      method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS), cache: "no-store",
    });
    if (!response.ok) { logEvent("warn", "security.bot_unavailable", { provider: "turnstile", status: response.status }); return "unavailable"; }
    reply = await response.json();
  } catch (error) {
    logEvent("warn", "security.bot_unavailable", { provider: "turnstile", cause: error instanceof Error ? { name: error.name } : { error: "NonError" } });
    return "unavailable";
  }
  if (!reply || typeof reply !== "object" || typeof (reply as { success?: unknown }).success !== "boolean") {
    logEvent("warn", "security.bot_unavailable", { provider: "turnstile", reason: "malformed_reply" });
    return "unavailable";
  }
  const r = reply as { success: boolean; hostname?: unknown; action?: unknown; challenge_ts?: unknown; "error-codes"?: unknown };
  const errorCodes = Array.isArray(r["error-codes"]) ? r["error-codes"].filter((c): c is string => typeof c === "string" && /^[a-z0-9-]{1,64}$/.test(c)).slice(0, 5) : [];
  if (errorCodes.some(code => code.startsWith("missing-input-secret") || code.startsWith("invalid-input-secret") || code === "internal-error")) {
    logEvent("error", "security.bot_unavailable", { provider: "turnstile", errorCodes });
    return "unavailable";
  }
  const reason = !r.success ? "rejected"
    : typeof r.hostname !== "string" || !config.hostnames.has(r.hostname.toLowerCase()) ? "hostname"
    : r.action !== input.action ? "action"
    : typeof r.challenge_ts !== "string" || !Number.isFinite(Date.parse(r.challenge_ts)) || now() - Date.parse(r.challenge_ts) > TURNSTILE_MAX_AGE_SECONDS * 1000 ? "stale"
    : null;
  if (reason) { logEvent("warn", "security.bot_rejected", { provider: "turnstile", action: input.action, reason, errorCodes }); return "fail"; }
  return "pass";
}

/** BotVerifier adapter for the existing seam (lib/security/bot-protection.ts). */
export function turnstileVerifier(config: Extract<TurnstileConfig, { state: "on" }>, fetchImpl?: Fetch): BotVerifier {
  return {
    id: "turnstile",
    verify: ({ action, token }) => (TURNSTILE_ACTIONS as readonly string[]).includes(action)
      ? verifyTurnstileToken({ token, action: action as TurnstileAction }, config, fetchImpl)
      : Promise.resolve("fail"),
  };
}
