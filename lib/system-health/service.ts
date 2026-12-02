import "server-only";
import { requirePermission } from "@/lib/authz/guards";
import { query } from "@/lib/db";
import { HEALTH_CHECKS, runHealthChecks } from "./registry";
import type { SystemHealthReport } from "./types";

export class SystemHealthError extends Error {
  constructor(readonly code: "SYSTEM_HEALTH_FORBIDDEN") { super(code); }
}

/**
 * Read-only System Health for Super Admins (settings.manage). No outbound probes, writes or sends;
 * checks read configuration presence/shape and database records only.
 */
export async function readSystemHealth(env: Readonly<Record<string, string | undefined>> = process.env): Promise<SystemHealthReport> {
  let actor: { id: string };
  try {
    actor = (await requirePermission("settings.manage")).account;
  } catch {
    throw new SystemHealthError("SYSTEM_HEALTH_FORBIDDEN");
  }
  const now = new Date();
  const results = await runHealthChecks(HEALTH_CHECKS, { env, read: (text, params = []) => query(text, params), actor, now });
  return { checkedAt: now.toISOString(), results };
}
