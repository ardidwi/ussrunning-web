// Shared refusal rule for the signed-in E2E harness. The harness is test-only infrastructure that lives
// outside app/, lib/, features/ and components/; production code never references it.
// It must be impossible to enable in production: every entry point calls assertHarnessAllowed().
export const HARNESS_HOST_SUFFIX = ".uss-e2e-harness.invalid";

export function harnessRefusal(env = process.env, argv = process.argv) {
  if (env.NODE_ENV === "production") return "NODE_ENV=production";
  if (env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL) return "Vercel environment";
  if (env.CI_PRODUCTION || env.NEXT_PHASE === "phase-production-build" || env.NEXT_PHASE === "phase-production-server") return "production phase";
  if (argv.some(arg => arg === "build" || arg === "start")) return "next build/start";
  if (env.USS_E2E_HARNESS !== "1") return "USS_E2E_HARNESS is not 1";
  return null;
}

export function assertHarnessAllowed(env = process.env, argv = process.argv) {
  const reason = harnessRefusal(env, argv);
  if (reason) throw new Error(`USS signed-in E2E harness refused: ${reason}.`);
}

// QA-03: every database variable the app or its tooling can read. lib/db/client.ts prefers
// USS_RUNTIME_DATABASE_URL over DATABASE_URL, so overriding only DATABASE_URL is not enough.
export const HARNESS_DATABASE_VARIABLES = Object.freeze([
  "USS_RUNTIME_DATABASE_URL", "DATABASE_URL", "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "POSTGRES_PRISMA_URL", "PGHOST", "PGHOST_UNPOOLED",
]);

/** Host of a connection string or bare host value, lower-cased; null when unparseable. */
function databaseHost(value) {
  const text = String(value).trim();
  if (!text) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text.toLowerCase();
  try { return new URL(text).hostname.toLowerCase(); } catch { return null; }
}

/**
 * Refuses any non-empty database variable that does not point at the reserved harness host. Returns the
 * variable name only (never its value), so a refusal can never print a real connection string.
 */
export function databaseRefusal(env = process.env) {
  for (const name of HARNESS_DATABASE_VARIABLES) {
    const value = env[name];
    if (value === undefined || String(value).trim() === "") continue;
    const host = databaseHost(value);
    if (!host || !host.endsWith(HARNESS_HOST_SUFFIX)) return `${name} points at a non-harness database host`;
  }
  if (!env.DATABASE_URL || !databaseHost(env.DATABASE_URL)?.endsWith(HARNESS_HOST_SUFFIX)) return "DATABASE_URL must point at the reserved harness host";
  return null;
}

/** Real database/provider hosts the harness must never contact, whatever the configuration says. */
export function isForbiddenHarnessHost(hostname) {
  const host = String(hostname).toLowerCase();
  return /(^|\.)neon\.tech$|(^|\.)neon\.build$|(^|\.)neondatabase\.(com|io)$|(^|\.)vercel-storage\.com$/.test(host);
}
