import { CONFIG_GROUPS, missingVariables } from "../env-validators.mjs";
import { turnstileConfig } from "@/lib/security/turnstile";
import { readRoleAuthority } from "../role-authority.mjs";
import type { HealthCheck } from "../types";

/**
 * Hardening lane (029) extensions of the single System Health registry. Read-only: catalog reads
 * and configuration shape only; no counters are read (the runtime role cannot), nothing is written.
 */
export const roleAuthorityCheck: HealthCheck = {
  id: "role-authority",
  label: "Role authority (027)",
  area: "database",
  async run({ env, read }) {
    if (missingVariables(env, CONFIG_GROUPS.database).length) return { state: "not_configured", evidence: "configuration", summary: "DATABASE_URL is not set." };
    const result = await readRoleAuthority(read);
    return result.problems.length
      ? { state: "failing", evidence: "runtime", summary: "Role provisioning or role-mutation protection needs review.", details: result.problems }
      : { state: "ok", evidence: "runtime", summary: "Member provisioning can run, and direct role changes are blocked for the runtime role." };
  },
};

export const abuseControlsCheck: HealthCheck = {
  id: "abuse-controls",
  label: "Rate limiting and bot protection",
  area: "security",
  async run({ env, read }) {
    if (missingVariables(env, CONFIG_GROUPS.database).length) return { state: "not_configured", evidence: "configuration", summary: "DATABASE_URL is not set, so durable limits cannot run." };
    const [row] = await read<{ executable: boolean | null }>(
      "SELECT has_function_privilege(current_user,to_regprocedure('uss.consume_rate_limit(text,text,integer,integer)'),'EXECUTE') AS executable " +
      "WHERE to_regprocedure('uss.consume_rate_limit(text,text,integer,integer)') IS NOT NULL");
    if (!row?.executable) return { state: "failing", evidence: "runtime", summary: "The durable rate-limit routine (029) is missing or not executable." };
    const turnstile = turnstileConfig(env);
    if (turnstile.state === "misconfigured")
      return { state: "failing", evidence: "configuration", summary: "Turnstile is switched on but " + turnstile.missing.join(" and ") + (turnstile.missing.length > 1 ? " are" : " is") + " missing or invalid, so sign-up runs without the human check." };
    const details = [turnstile.state === "on"
      ? "Cloudflare Turnstile: on (sign-up always; sign-in, forgot and reset after repeated attempts). Key values are never shown."
      : "Cloudflare Turnstile: off (USS_TURNSTILE_ENABLED is not \"true\"). Honeypot and minimum-time checks only."];
    if (env.VERCEL !== "1") {
      return { state: "unknown", evidence: "runtime", summary: "Limits are active, but outside Vercel every client shares one coarse bucket.", details };
    }
    if (!env.NEON_AUTH_COOKIE_SECRET?.trim()) details.push("Client keys are hashed without a deployment secret.");
    return { state: "ok", evidence: "runtime", summary: "Durable limits are executable and keyed by the platform client address.", details };
  },
};
