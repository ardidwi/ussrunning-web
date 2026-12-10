import { defineConfig } from "@playwright/test";

const port = 3185;
const baseURL = "http://127.0.0.1:" + port;

export default defineConfig({
  testDir: "./e2e",
  // Signed-in specs use a separate Playwright configuration.
  testIgnore: ["signed-in/**"],
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    browserName: "chromium",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port " + port,
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      // QA-03: the app prefers USS_RUNTIME_DATABASE_URL; public e2e must never reach any real database.
      DATABASE_URL: "",
      USS_RUNTIME_DATABASE_URL: "",
      DATABASE_URL_UNPOOLED: "",
      POSTGRES_URL: "",
      POSTGRES_URL_NON_POOLING: "",
      PGHOST: "",
      NEON_AUTH_BASE_URL: "",
      NEON_AUTH_COOKIE_SECRET: "",
      RESEND_API_KEY: "",
      CRON_SECRET: "",
      // Enables the test-only /test-boundary route (404 everywhere else).
      USS_TEST_BOUNDARIES: "1",
    },
  },
});
