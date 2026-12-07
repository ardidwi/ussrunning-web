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
  const page = readFileSync("app/login/page.tsx", "utf8");
  assert.match(page, /cookies\(\)\)\.has\(NEON_AUTH_SESSION_COOKIE_NAME\)/);
  assert.match(page, /return \(await getAuthenticatedUser\(\)\) !== null/);
  assert.match(page, /const returnTo = safeReturnPath\(params\.returnTo\)/);
  assert.match(page, /flow === "login" && params\.reason !== "session-expired" && await hasSession\(\)/);
  assert.match(page, /redirect\(returnTo\)/);
});

test("verification and recovery feedback preserve sanitized navigation intent", () => {
  const feedback = readFileSync("features/shared/ServiceFeedback.tsx", "utf8");
  const auth = readFileSync("components/auth/AuthFlow.tsx", "utf8");
  assert.match(feedback, /flow=verify&returnTo=\$\{encodeURIComponent\(safeReturnPath\(returnTo\)\)\}/);
  assert.match(auth, /new URLSearchParams\(\{ flow, returnTo: safeReturnPath\(returnTo\) \}\)/);
  assert.match(auth, /<LinkButton href=\{loginHref\} variant="secondary">/);
});
