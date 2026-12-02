// Loaded only by playwright.harness.config.ts via NODE_OPTIONS=--import into `next dev`.
// Redirects the Neon HTTP SQL endpoint for the reserved *.uss-e2e-harness.invalid host to the local
// PGlite harness. Inert (and fatal) in production; every call re-checks the guard.
import { assertHarnessAllowed, harnessRefusal, HARNESS_HOST_SUFFIX } from "./guard.mjs";

assertHarnessAllowed();
const target = process.env.USS_E2E_HARNESS_ORIGIN;
if (!target || !/^http:\/\/(127\.0\.0\.1|localhost):314\d$/.test(target)) {
  throw new Error("USS signed-in E2E harness refused: USS_E2E_HARNESS_ORIGIN must be a loopback port 3140-3149.");
}
const original = globalThis.fetch;
globalThis.fetch = async function harnessFetch(input, init) {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (!url.hostname.endsWith(HARNESS_HOST_SUFFIX)) return original(input, init);
  const refusal = harnessRefusal(process.env, []);
  if (refusal) throw new Error(`USS signed-in E2E harness refused at request time: ${refusal}.`);
  return original(new URL(url.pathname + url.search, target), init);
};
