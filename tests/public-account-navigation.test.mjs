import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Source regression only. Browser acceptance must exercise a signed-in
// member and a signed-out visitor through both desktop and mobile navigation.
test("public MY USS links share the protected dashboard destination", () => {
  const header = readFileSync("components/SiteHeader.tsx", "utf8");
  assert.match(header, /const accountHref = "\/dashboard";/);
  assert.match(header, /<LinkButton\s+href=\{accountHref\}\s+variant="navigation"/);
  assert.match(header, /\["MY USS", accountHref\]/);
});

test("ordinary login resumes only a validated session; recovery remains reachable", () => {
  // P0b: the session check is shared with /join and the private shells (lib/auth/signed-in.ts).
  const helper = readFileSync("lib/auth/signed-in.ts", "utf8");
  assert.match(helper, /cookies\(\)\)\.has\(NEON_AUTH_SESSION_COOKIE_NAME\)\) return "none"/);
  assert.match(helper, /if \(!user\) return "expired";/);
  assert.match(helper, /return ended === "signed_out_all" \? "signed_out_all" : ended \? "expired" : "active";/);
  assert.match(helper, /catch \{\s*return "unknown";/);
  assert.match(helper, /return \(await sessionPresence\(\)\) === "active"/);
  const page = readFileSync("app/login/page.tsx", "utf8");
  assert.match(page, /const returnTo = safeReturnPath\(params\.returnTo\)/);
  assert.match(page, /flow === "login" && !keepsSignInForm\(params\.reason\) && await hasActiveSession\(\)/);
  assert.match(page, /redirect\(returnTo\)/);
});

test("private shells send an ended session to sign-in and back, but not during an auth outage", () => {
  const helper = readFileSync("lib/auth/signed-in.ts", "utf8");
  assert.match(helper, /if \(presence !== "none" && presence !== "expired" && presence !== "signed_out_all"\) return;/);
  assert.match(helper, /safeReturnPath\(\(await headers\(\)\)\.get\(REQUEST_PATH_HEADER\)/);
  assert.match(helper, /if \(presence === "expired"\) login\.set\("reason", "session-expired"\)/);
  assert.match(helper, /if \(presence === "signed_out_all"\) login\.set\("reason", "signed_out_all"\)/);
  const proxy = readFileSync("proxy.ts", "utf8");
  assert.match(proxy, /headers\.set\(REQUEST_PATH_HEADER, `\$\{pathname\}\$\{search\}`\)/);
  for (const file of ["app/dashboard/layout.tsx", "app/admin/page.tsx"])
    assert.match(readFileSync(file, "utf8"), /await redirectWhenSessionEnded\(\);/);
});

test("verification and recovery feedback preserve sanitized navigation intent", () => {
  const feedback = readFileSync("features/shared/ServiceFeedback.tsx", "utf8");
  const auth = readFileSync("components/auth/AuthFlow.tsx", "utf8");
  assert.match(feedback, /flow=verify&returnTo=\$\{encodeURIComponent\(safeReturnPath\(returnTo\)\)\}/);
  assert.match(auth, /new URLSearchParams\(\{ flow, returnTo: safeReturnPath\(returnTo\) \}\)/);
  assert.match(auth, /<LinkButton href=\{loginHref\} variant="secondary">/);
});
