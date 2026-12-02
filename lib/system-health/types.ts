/**
 * System Health state model (owner requirement, wave 3 Settings & Ops).
 *
 * States are deliberately conservative:
 * - ok             the capability was actually exercised and evidence exists (the current signed-in
 *                  session, a read-only query that ran, a provider-accepted send recorded in the DB).
 *                  Configuration alone is never "ok" for a runtime capability.
 * - not_configured required configuration is missing.
 * - failing        configuration is invalid, a read-only probe failed, or records show recent failures.
 * - unknown        configured but untested / no evidence yet / the check could not complete.
 *
 * Output is safe to show to a Super Admin: code-owned sentences, variable NAMES, counts and timestamps.
 * Never values, hostnames, bucket names, keys or connection strings.
 */
export type HealthState = "ok" | "not_configured" | "failing" | "unknown";
export type HealthEvidence = "configuration" | "runtime" | "records" | "none";
export type HealthArea = "configuration" | "database" | "authentication" | "email" | "storage" | "scheduler" | "security";

export type HealthOutcome = Readonly<{
  state: HealthState;
  /** One code-owned sentence. */
  summary: string;
  /** Variable names or code-owned validator messages; never values. */
  details?: readonly string[];
  evidence: HealthEvidence;
  /** ISO timestamp of the newest evidence record, when record-based. */
  lastEvidenceAt?: string | null;
}>;

export type HealthContext = Readonly<{
  env: Readonly<Record<string, string | undefined>>;
  /** Read-only SQL. Checks never write, send, upload or call external providers. */
  read: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
  /** The signed-in Super Admin running the view (proves the auth provider for this request). */
  actor: Readonly<{ id: string }>;
  now: Date;
}>;

/**
 * Extension point: a check is a read-only function of the context. The Hardening lane (029) adds
 * runtime-privilege and provider checks by creating lib/system-health/checks/<name>.ts and appending
 * it to HEALTH_CHECKS in lib/system-health/registry.ts. Ids must be unique (enforced by a test).
 */
export type HealthCheck = Readonly<{
  id: string;
  label: string;
  area: HealthArea;
  run: (context: HealthContext) => Promise<HealthOutcome>;
}>;

export type HealthCheckResult = HealthOutcome & Readonly<{ id: string; label: string; area: HealthArea; checkedAt: string }>;
export type SystemHealthReport = Readonly<{ checkedAt: string; results: readonly HealthCheckResult[] }>;

export const HEALTH_STATE_LABELS: Readonly<Record<HealthState, string>> = {
  ok: "OK",
  not_configured: "Not configured",
  failing: "Failing",
  unknown: "Unknown / not tested",
};
