import { defineConfig } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { EVENT_PASS_TEST_KEY, EVENT_PASS_TEST_KEY_ID } from "./e2e/harness/pass-key.mjs";

/**
 * Signed-in browser harness for real /dashboard and /admin routes (test-only).
 * Run: npm run test:e2e:signed-in   (after `npm run test:e2e`; both use `next dev`).
 *
 * - e2e/harness/server.mjs: loopback PGlite with every migration + synthetic seed, exposed through the
 *   Neon SQL-over-HTTP protocol, and a fake Neon Auth /get-session for synthetic personas.
 * - e2e/harness/preload.mjs: --import preload for `next dev` that routes only the reserved
 *   *.uss-e2e-harness.invalid database host to that server.
 * Production code has no harness switch. The preload and server refuse NODE_ENV=production, Vercel,
 * next build/start and a missing USS_E2E_HARNESS=1 (tests/e2e-harness-guard.test.mjs).
 */
const appPort = 3140;
const harnessPort = 3141;
const baseURL = "http://localhost:" + appPort;
const harnessOrigin = "http://127.0.0.1:" + harnessPort;

export default defineConfig({
  testDir: "./e2e/signed-in",
  outputDir: "./test-results/signed-in",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: {
    baseURL,
    browserName: "chromium",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node e2e/harness/server.mjs",
      url: harnessOrigin + "/health",
      timeout: 120_000,
      reuseExistingServer: false,
      env: { USS_E2E_HARNESS: "1", USS_E2E_HARNESS_PORT: String(harnessPort), NODE_ENV: "test" },
    },
    {
      command: "node node_modules/next/dist/bin/next dev --hostname localhost --port " + appPort,
      url: baseURL,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NEXT_TELEMETRY_DISABLED: "1",
        USS_E2E_HARNESS: "1",
        USS_E2E_HARNESS_ORIGIN: harnessOrigin,
        NODE_OPTIONS: "--import=" + pathToFileURL(resolve("e2e/harness/preload.mjs")).href,
        DATABASE_URL: "postgresql://e2e:e2e@db.uss-e2e-harness.invalid/uss",
        // QA-03: lib/db/client.ts prefers USS_RUNTIME_DATABASE_URL; blank every other database variable so neither
        // the parent shell nor a .env* file (next dev keeps keys already present, even empty) can win.
        USS_RUNTIME_DATABASE_URL: "",
        DATABASE_URL_UNPOOLED: "",
        POSTGRES_URL: "",
        POSTGRES_URL_NON_POOLING: "",
        POSTGRES_PRISMA_URL: "",
        PGHOST: "",
        PGHOST_UNPOOLED: "",
        NEON_AUTH_BASE_URL: harnessOrigin + "/auth",
        // Test-only literal; never a real secret.
        NEON_AUTH_COOKIE_SECRET: "e2e-harness-cookie-secret-not-real-0000000000",
        // Test-only Event Pass keyring so the lifecycle spec can issue and scan a real pass (never a real key).
        EVENT_PASS_TOKEN_KEYS: JSON.stringify({ [EVENT_PASS_TEST_KEY_ID]: EVENT_PASS_TEST_KEY }),
        EVENT_PASS_TOKEN_KEY_ID: EVENT_PASS_TEST_KEY_ID,
        APP_BASE_URL: baseURL,
        RESEND_API_KEY: "",
        CRON_SECRET: "",
        AWS_ENDPOINT_URL_S3: "",
      },
    },
  ],
});
