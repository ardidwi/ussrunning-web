import { configurationCheck, databaseCheck, migrationLedgerCheck, migrationsCheck, runtimePrivilegesCheck } from "./checks/platform";
import { authenticationCheck, emailAcceptanceCheck, emailConfigurationCheck, emailDeliveryCheck, operationalAcceptanceCheck, privateStorageCheck, publicStorageCheck, schedulerCheck } from "./checks/providers";
import { abuseControlsCheck, roleAuthorityCheck } from "./checks/hardening";
import type { HealthCheck, HealthCheckResult, HealthContext } from "./types";

/**
 * The single System Health registry. EXTENSION POINT for later lanes (e.g. Hardening 029):
 * add a read-only check module under ./checks and append it here. Do not create a second registry.
 */
export const HEALTH_CHECKS: readonly HealthCheck[] = [
  configurationCheck,
  databaseCheck,
  migrationsCheck,
  migrationLedgerCheck,
  runtimePrivilegesCheck,
  roleAuthorityCheck,
  authenticationCheck,
  emailConfigurationCheck,
  emailAcceptanceCheck,
  emailDeliveryCheck,
  publicStorageCheck,
  privateStorageCheck,
  schedulerCheck,
  abuseControlsCheck,
  operationalAcceptanceCheck,
];

export const HEALTH_CHECK_TIMEOUT_MS = 3000;

/** Runs every check independently; a thrown or slow check is reported as unknown, never ok. */
export async function runHealthChecks(checks: readonly HealthCheck[], context: HealthContext, timeoutMs = HEALTH_CHECK_TIMEOUT_MS): Promise<HealthCheckResult[]> {
  return Promise.all(checks.map(async check => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), timeoutMs); });
    try {
      const outcome = await Promise.race([check.run(context), timeout]);
      return { ...outcome, id: check.id, label: check.label, area: check.area, checkedAt: context.now.toISOString() };
    } catch (error) {
      const timedOut = error instanceof Error && error.message === "timeout";
      return {
        id: check.id, label: check.label, area: check.area, checkedAt: context.now.toISOString(),
        state: "unknown" as const, evidence: "none" as const,
        summary: timedOut ? "The check did not finish in time." : "The check could not complete.",
      };
    } finally {
      clearTimeout(timer);
    }
  }));
}
