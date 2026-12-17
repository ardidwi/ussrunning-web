import "server-only";
import { neon } from "@neondatabase/serverless";
import { DatabaseError, normalizeDatabaseError } from "./errors";
import { logEvent } from "@/lib/observability/logger";

let cached: ReturnType<typeof neon> | undefined;
let cachedUrl: string | undefined;

/**
 * Runtime connection: USS_RUNTIME_DATABASE_URL (Production-only, least-privilege `uss_app` role) when set, otherwise
 * DATABASE_URL (managed by the Neon integration and shared with Preview). Migrations never use this; they run with the
 * owner URL. Keep identical to runtimeDatabaseUrl() in lib/system-health/env-validators.mjs (parity-tested).
 */
function runtimeDatabaseUrl(): { url: string | undefined; source: "USS_RUNTIME_DATABASE_URL" | "DATABASE_URL" } {
  const preferred = process.env.USS_RUNTIME_DATABASE_URL?.trim();
  if (preferred) return { url: preferred, source: "USS_RUNTIME_DATABASE_URL" };
  return { url: process.env.DATABASE_URL?.trim() || undefined, source: "DATABASE_URL" };
}

/** Production database endpoint (Neon endpoint ids are not secrets). Non-production deployments must never reach it. */
const PRODUCTION_DB_ENDPOINT = "ep-still-river-au4rkcdl";
const OWNER_ROLES = new Set(["neondb_owner"]);

/**
 * Deployment guard, enforced before any connection (owner approval 2026-12-16, preview credential plan):
 * - Production must use the least-privilege USS_RUNTIME_DATABASE_URL; it never falls back to the integration-managed
 *   DATABASE_URL (owner role).
 * - Preview and Development deployments may not connect to the production endpoint or as a database owner role.
 * Local runs and tests (no VERCEL_ENV) are unaffected. Messages name variables only, never values or hosts.
 */
function assertDeploymentMayConnect(parsed: URL, source: "USS_RUNTIME_DATABASE_URL" | "DATABASE_URL") {
  const deployment = process.env.VERCEL_ENV?.trim();
  if (!deployment) return;
  if (deployment === "production") {
    if (source !== "USS_RUNTIME_DATABASE_URL") throw new DatabaseError("DB_NOT_CONFIGURED", "Production requires USS_RUNTIME_DATABASE_URL; it does not fall back to DATABASE_URL.");
    return;
  }
  const endpoint = parsed.hostname.toLowerCase().split(".")[0].replace(/-pooler$/, "");
  const user = decodeURIComponent(parsed.username).toLowerCase();
  if (endpoint === PRODUCTION_DB_ENDPOINT || OWNER_ROLES.has(user)) {
    throw new DatabaseError("DB_NOT_CONFIGURED", `${source} is not allowed for this ${deployment} deployment: non-production deployments must use a separate database with a least-privilege role.`);
  }
}

export function isDatabaseConfigured() {
  // Preserve legacy presence semantics: invalid whitespace config must not enable demo fallback.
  return Boolean(process.env.USS_RUNTIME_DATABASE_URL?.trim() || process.env.DATABASE_URL);
}

export function getSql() {
  const { url, source } = runtimeDatabaseUrl();
  if (!url) throw new DatabaseError("DB_NOT_CONFIGURED", "DATABASE_URL is missing. Configure a server-side PostgreSQL connection string.");
  let parsed: URL;
  try {
    parsed = new URL(url);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol)) throw new Error();
  } catch {
    throw new DatabaseError("DB_NOT_CONFIGURED", `${source} must be a valid PostgreSQL connection string.`);
  }
  assertDeploymentMayConnect(parsed, source);
  if (!cached || cachedUrl !== url) {
    cached = neon(url);
    cachedUrl = url;
  }
  return cached;
}

/**
 * D5.3: true for failures that mean "the database could not be reached or is refusing work" rather
 * than an ordinary SQL outcome (constraint, permission, validation): no SQLSTATE at all (transport /
 * fetch failure), class 08 connection exceptions, 57P0x shutdowns and 53300 connection exhaustion.
 */
export function isConnectivityFailure(error: unknown): boolean {
  if (error instanceof DatabaseError) return false; // Already classified by application code.
  const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
  if (!/^[0-9A-Z]{5}$/.test(code)) return true;
  return code.startsWith("08") || /^57P0[1-3]$/.test(code) || code === "53300";
}

/** SQL text must be developer-owned; all external values go in params. */
export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const sql = getSql();
  try {
    return await sql.query(text, params) as T[];
  } catch (error) {
    // Logged without SQL text, parameters, host or the driver message; the error is rethrown unchanged.
    if (isConnectivityFailure(error)) logEvent("error", "db.connectivity_failure", { cause: error });
    throw error;
  }
}

/** Opt-in sanitized errors for new repositories. Legacy query preserves SQLSTATE/constraint handling. */
export async function querySafe<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  try { return await query<T>(text, params); }
  catch (error) { throw normalizeDatabaseError(error); }
}
