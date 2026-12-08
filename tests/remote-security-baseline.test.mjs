import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync("next.config.ts", "utf8");
const ci = readFileSync(".github/workflows/ci.yml", "utf8");

// Source regression tests; the real response headers and scanner must also be
// verified against a production build in an isolated preview.
test("security header baseline preserves first-party camera access", () => {
  assert.match(config, /poweredByHeader: false/);
  assert.match(config, /base-uri 'self'; object-src 'none'; frame-ancestors 'none'/);
  assert.match(config, /X-Content-Type-Options", value: "nosniff"/);
  assert.match(config, /X-Frame-Options", value: "DENY"/);
  assert.match(config, /camera=\(self\), microphone=\(\), geolocation=\(\)/);
  assert.match(config, /Referrer-Policy", value: "no-referrer"/);
});

test("candidate CSP is report-only and HSTS is scoped to production", () => {
  assert.match(config, /Content-Security-Policy", value: baselineCsp/);
  assert.match(config, /Content-Security-Policy-Report-Only", value: candidateCsp/);
  assert.match(config, /worker-src 'self' blob:/);
  assert.match(config, /process\.env\.VERCEL_ENV === "production"/);
  assert.match(config, /Strict-Transport-Security", value: "max-age=31536000"/);
});

test("CI has dependency auditing and read-only workflow credentials", () => {
  assert.match(ci, /npm audit --audit-level=high/);
  assert.match(ci, /permissions:\s+contents: read/);
  assert.equal((ci.match(/persist-credentials: false/g) ?? []).length, 2);
  // CodeQL is deferred by the owner (2026-12-08): no workflow may request security-events write until it lands.
  assert.doesNotMatch(ci, /security-events: write/);
});
