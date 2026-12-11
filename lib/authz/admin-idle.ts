import "server-only";
import { cache } from "react";
import { query } from "@/lib/db";
import type { Permission, SystemRole } from "./permissions";

/** 037 owner decision: CMS sessions of admins and super admins end after 2 hours without CMS activity. */
export const ADMIN_IDLE_MINUTES = 120;
const IDLE_ROLES: readonly SystemRole[] = ["admin", "super_admin"];

/** Crew-only scanner accounts are excluded; member self-service ("*.self") is not CMS activity. */
export function idleApplies(roles: readonly SystemRole[], permissions: readonly Permission[]): boolean {
  return roles.some(role => IDLE_ROLES.includes(role)) && permissions.some(permission => !permission.endsWith(".self"));
}

/**
 * Records CMS activity for this session and reports whether it was already idle. The database writes at
 * most once a minute per account (uss.touch_admin_session). Once per request.
 */
export const touchAdminActivity = cache(async (accountId: string): Promise<"OK" | "IDLE"> => {
  // Loaded lazily so the authorization guard does not pull the auth SDK into every importer. The provider
  // session was already read (and cached) for this request when the account was resolved.
  let started: string | null = null;
  try {
    started = await (await import("@/lib/auth/session")).getSessionStartedAt();
  } catch {
    started = null;
  }
  if (!started) return "OK";
  const [row] = await query<{ code: string }>("SELECT uss.touch_admin_session($1,$2) AS code", [accountId, started]);
  if (row?.code === "IDLE") return "IDLE";
  if (row?.code === "OK") return "OK";
  throw new Error("admin activity unavailable");
});
