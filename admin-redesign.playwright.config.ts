import { defineConfig } from "@playwright/test";
import harness from "./playwright.harness.config";

const port = process.env.PORT ?? "3101";
if (port !== "3101") throw new Error("Admin redesign QA uses port 3101.");
if (!Array.isArray(harness.webServer)) throw new Error("The signed-in QA harness requires its two loopback servers.");
const [seedServer, appServer] = harness.webServer;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  ...harness,
  testMatch: "admin-redesign.spec.ts",
  outputDir: "./test-results/admin-redesign",
  use: { ...harness.use, baseURL },
  webServer: [
    seedServer,
    {
      ...appServer,
      command: `node node_modules/next/dist/bin/next dev --hostname localhost --port ${port}`,
      url: baseURL,
      env: { ...appServer.env, APP_BASE_URL: baseURL },
    },
  ],
});
