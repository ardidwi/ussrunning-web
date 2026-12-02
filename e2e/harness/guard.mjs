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
