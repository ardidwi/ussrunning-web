// Cloudflare Turnstile behind an owner switch (HARDENING-PLAN-2026-12 §1). No network: fetch is always a double.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";

const lines = [];
const logger = { logEvent: (level, event, context) => lines.push(JSON.stringify({ level, event, ...context })) };
const ts = loader({ "@/lib/observability/logger": logger })("lib/security/turnstile.ts");
const challenge = loader({
  "@/lib/observability/logger": logger,
  "@/lib/security/rate-limit": { databaseRateLimitStore: async () => { throw new Error("tests pass a store"); } },
  "@/lib/security/client-key": { subjectHash: (ns, v) => "h:" + ns + ":" + v },
})("lib/auth/challenge.ts");
const flow = loader({ "./server": {}, "./cutover-account": {}, "./verification-actions": {}, "./email-verification": {} })("lib/auth/flow-service.ts");
const audit = loader({})("lib/security/security-audit.ts");

const SECRET = "0x4AAAAAAAsecretSECRETsecret";
const SITE = "0x4AAAAAAAsitekeySITEKEY";
const ENV = { USS_TURNSTILE_ENABLED: "true", TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: SECRET, APP_BASE_URL: "https://www.ussrunning.com" };
const on = ts.turnstileConfig(ENV);
const NOW = Date.parse("2026-12-08T10:00:00Z");
const reply = (body, status = 200) => async (url, init) => {
  reply.last = { url, body: String(init.body) };
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
};
const good = { success: true, hostname: "www.ussrunning.com", action: "register", challenge_ts: "2026-12-08T09:59:00Z" };
const verify = (body, extra = {}) => ts.verifyTurnstileToken({ token: "token-abc", action: "register", ...extra }, on, typeof body === "function" ? body : reply(body), () => NOW);

test("switch: off unless USS_TURNSTILE_ENABLED is exactly \"true\"; enabled without keys is misconfigured (never silent)", () => {
  assert.equal(ts.turnstileConfig({}).state, "off");
  assert.equal(ts.turnstileConfig({ ...ENV, USS_TURNSTILE_ENABLED: "1" }).state, "off");
  assert.deepEqual(ts.turnstileConfig({ USS_TURNSTILE_ENABLED: "true" }), { state: "misconfigured", missing: ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"] });
  assert.deepEqual(ts.turnstileConfig({ ...ENV, TURNSTILE_SECRET_KEY: " " }).missing, ["TURNSTILE_SECRET_KEY"]);
  assert.equal(on.state, "on");
  assert.deepEqual([...on.hostnames].sort(), ["ussrunning.com", "www.ussrunning.com"]);
  // Preview hosts are accepted only in preview.
  assert.ok(ts.allowedHostnames({ ...ENV, VERCEL_ENV: "preview", VERCEL_URL: "app-git-x.vercel.app" }).has("app-git-x.vercel.app"));
  assert.ok(!ts.allowedHostnames({ ...ENV, VERCEL_ENV: "production", VERCEL_URL: "app-git-x.vercel.app" }).has("app-git-x.vercel.app"));
  // The browser only ever gets the site key.
  assert.deepEqual(ts.publicChallenge(on), { provider: "turnstile", siteKey: SITE });
  assert.equal(ts.publicChallenge(ts.turnstileConfig({})), undefined);
  lines.length = 0;
  assert.equal(ts.publicChallenge(ts.turnstileConfig({ USS_TURNSTILE_ENABLED: "true" })), undefined);
  assert.match(lines[0], /security\.turnstile_misconfigured/);
});

test("verifier: pass only on success + our hostname + same action + fresh challenge; posts to siteverify", async () => {
  assert.equal(await verify(good), "pass");
  assert.equal(reply.last.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.match(reply.last.body, /response=token-abc/);
  assert.equal(await verify({ ...good, hostname: "ussrunning.com" }), "pass");
  assert.equal(await verify({ ...good, success: false, "error-codes": ["invalid-input-response"] }), "fail");
  assert.equal(await verify({ ...good, hostname: "evil.example" }), "fail");
  assert.equal(await verify({ ...good, action: "login" }), "fail");
  assert.equal(await verify({ ...good, challenge_ts: "2026-12-08T09:50:00Z" }), "fail", "older than 300 s");
  assert.equal(await verify({ ...good, challenge_ts: "not-a-date" }), "fail");
});

test("verifier: provider trouble is \"unavailable\" (callers fail closed); a missing token never calls the provider", async () => {
  assert.equal(await verify("not json"), "unavailable");
  assert.equal(await verify({ hello: 1 }), "unavailable");
  assert.equal(await verify(reply(good, 503)), "unavailable");
  assert.equal(await verify(async () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); }), "unavailable");
  assert.equal(await verify({ success: false, "error-codes": ["invalid-input-secret"] }), "unavailable", "a bad secret is our fault, not the visitor's");
  let called = 0;
  const counting = async () => { called++; return new Response("{}"); };
  for (const token of [null, "", "a b", "x".repeat(2049)]) assert.equal(await ts.verifyTurnstileToken({ token, action: "register" }, on, counting, () => NOW), "fail");
  assert.equal(called, 0);
});

test("logs never carry the secret, the token or the visitor's address", async () => {
  lines.length = 0;
  await verify({ ...good, hostname: "evil.example" });
  await verify(async () => { throw new Error("boom " + SECRET); });
  const all = lines.join("\n");
  assert.ok(lines.length >= 2);
  for (const secret of [SECRET, "token-abc", "boom"]) assert.ok(!all.includes(secret), secret);
});

const client = { kind: "network", hash: "a".repeat(64) };
function counters(allowed = () => true) {
  const calls = [];
  return { calls, store: async (scope, subject, limit, windowSeconds) => { calls.push({ scope, subject, limit, windowSeconds }); return { allowed: allowed(scope), retryAfterSeconds: 0 }; } };
}
const verdict = (v) => { const fn = async () => { fn.calls++; return v; }; fn.calls = 0; return fn; };

test("challenge rules: off or misconfigured never requires a check and touches no counter", async () => {
  const c = counters();
  for (const config of [ts.turnstileConfig({}), ts.turnstileConfig({ USS_TURNSTILE_ENABLED: "true" })])
    for (const op of ["register", "login", "forgot", "reset", "verify", "resend"])
      assert.equal(await challenge.assessAuthChallenge(op, { email: "a@b.test", token: null, client }, { config, store: c.store }), "not_required");
  assert.equal(c.calls.length, 0);
});

test("challenge rules: sign-up always needs a passing token; failure and provider outage both fail closed", async () => {
  const c = counters();
  assert.equal(await challenge.assessAuthChallenge("register", { email: "a@b.test", token: null, client }, { config: on, store: c.store }), "required");
  assert.equal(await challenge.assessAuthChallenge("register", { email: "a@b.test", token: "t", client }, { config: on, store: c.store, verify: verdict("pass") }), "passed");
  assert.equal(await challenge.assessAuthChallenge("register", { email: "a@b.test", token: "t", client }, { config: on, store: c.store, verify: verdict("fail") }), "failed");
  assert.equal(await challenge.assessAuthChallenge("register", { email: "a@b.test", token: "t", client }, { config: on, store: c.store, verify: verdict("unavailable") }), "failed");
  assert.equal(await challenge.assessAuthChallenge("register", { email: "a@b.test", token: "t", client }, { config: on, store: c.store, verify: async () => { throw new Error("x"); } }), "failed");
  assert.equal(c.calls.length, 0, "sign-up does not use the attempt counters");
});

test("challenge rules: sign-in needs a check only over the threshold; same keys for known and unknown emails", async () => {
  const quiet = counters();
  const v = verdict("pass");
  assert.equal(await challenge.assessAuthChallenge("login", { email: "Known@B.test ", token: null, client }, { config: on, store: quiet.store, verify: v }), "not_required");
  assert.equal(v.calls, 0, "un-challenged sign-ins never call the provider");
  assert.deepEqual(quiet.calls.map(c => [c.scope, c.limit, c.windowSeconds]), [["auth.login.challenge.account", 3, 900], ["auth.login.challenge.network", 10, 900]]);
  assert.match(quiet.calls[0].subject, /:known@b\.test$/, "email subject is normalised (then hashed in production)");

  const busy = counters(scope => scope !== "auth.login.challenge.account");
  assert.equal(await challenge.assessAuthChallenge("login", { email: "x@b.test", token: null, client }, { config: on, store: busy.store }), "required");
  assert.equal(busy.calls.length, 2, "every counter is still counted");
  assert.equal(await challenge.assessAuthChallenge("login", { email: "x@b.test", token: "t", client }, { config: on, store: busy.store, verify: verdict("pass") }), "passed");
  assert.equal(await challenge.assessAuthChallenge("forgot", { email: "x@b.test", token: "t", client }, { config: on, store: counters(() => false).store, verify: verdict("fail") }), "failed");
  assert.equal(await challenge.assessAuthChallenge("reset", { token: null, client }, { config: on, store: counters(() => false).store }), "required");
  // A counter outage requires the check instead of waving the attempt through.
  assert.equal(await challenge.assessAuthChallenge("login", { email: "x@b.test", token: null, client }, { config: on, store: async () => { throw new Error("db"); } }), "required");
  // Coarse (off-platform) clients share one bucket, so the network threshold is higher.
  const coarse = counters();
  await challenge.assessAuthChallenge("reset", { token: null, client: { kind: "coarse", hash: client.hash } }, { config: on, store: coarse.store });
  assert.equal(coarse.calls[0].limit, 200);
});

const registration = { email: "runner@example.test", password: "safe-password-123", confirmPassword: "safe-password-123", fullName: "Test Member", consent: "true" };
function form(values) { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, String(v)); return f; }
function deps(outcome) {
  const seen = { signup: 0, login: 0, challenge: [] };
  return { seen, deps: {
    configured: () => true,
    rateLimit: async () => ({ allowed: true }),
    challenge: async (op, email, token) => { seen.challenge.push([op, email, token]); return outcome; },
    signup: async () => { seen.signup++; return { data: { user: { id: "p" }, token: "t" } }; },
    login: async () => { seen.login++; return { error: { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 } }; },
    account: async () => null, consent: async () => {}, resend: async () => ({ ok: true, code: "VERIFICATION_ISSUED" }),
    verify: async () => ({ ok: true, code: "VERIFICATION_SUCCESS" }), forgot: async () => ({ data: { status: true } }), reset: async () => ({ data: { status: true } }),
  } };
}

test("auth flow: a required or failed check stops sign-up and sign-in before the provider, disposable list or email", async () => {
  for (const [outcome, code] of [["required", "CHALLENGE_REQUIRED"], ["failed", "CHALLENGE_FAILED"]]) {
    const d = deps(outcome);
    assert.deepEqual(await flow.executeAuthFlow("register", form({ ...registration, email: "x@mailinator.com", challengeToken: "tok" }), undefined, d.deps), { state: "error", code });
    assert.deepEqual(await flow.executeAuthFlow("login", form({ email: "runner@example.test", password: "whatever-123" }), undefined, d.deps), { state: "error", code });
    assert.equal(d.seen.signup + d.seen.login, 0);
    assert.deepEqual(d.seen.challenge[0], ["register", "x@mailinator.com", "tok"]);
    assert.deepEqual(d.seen.challenge[1], ["login", "runner@example.test", null], "an absent token is null, not an empty string");
  }
  const open = deps("not_required");
  const result = await flow.executeAuthFlow("login", form({ email: "runner@example.test", password: "whatever-123", challengeToken: "" }), undefined, open.deps);
  assert.equal(result.code, "INVALID_CREDENTIALS", "with no check required the flow is unchanged");
  assert.equal(open.seen.login, 1);
  // Unknown fields are still refused, and the token field is only accepted where a check can apply.
  assert.equal((await flow.executeAuthFlow("verify", form({ token: "t", challengeToken: "x" }), undefined, open.deps)).code, "VALIDATION_ERROR");
});

test("a failed check is audited as security.challenge_failed (403) with no token", () => {
  const row = audit.denialRow({ kind: "challenge_failed", status: 403, scope: "auth.register", code: "CHALLENGE_FAILED", requestId: "gen:abcdefgh12", networkDigest: "n1:" + "b".repeat(64) });
  assert.deepEqual(row.summary, { scope: "auth.register", status: 403, code: "CHALLENGE_FAILED" });
  assert.equal(row.action, "security.challenge_failed");
  assert.equal(audit.denialRow({ kind: "challenge_passed", status: 403, scope: "auth.register", code: "X" }), null);
});

test("UI, CSP and health: widget only with a server-sent site key; Cloudflare allowed in the candidate CSP; health shows the switch", () => {
  const ui = readFileSync("components/auth/AuthFlow.tsx", "utf8");
  assert.match(ui, /showChallenge = Boolean\(policy\.challenge && challengeAction && \(flow === "register" \|\| challengeAsked\)\)/);
  assert.match(ui, /key=\{challengeRound\}/, "single-use tokens: the widget is remounted after each submit");
  const widget = readFileSync("components/auth/TurnstileWidget.tsx", "utf8");
  assert.match(widget, /"expired-callback"/);
  assert.match(widget, /"response-field": false/);
  for (const page of ["app/join/page.tsx", "app/login/page.tsx"]) assert.match(readFileSync(page, "utf8"), /getAuthFormPolicy\(\)/);
  assert.ok(!/TURNSTILE_SECRET_KEY/.test(readFileSync("lib/auth/form-policy.ts", "utf8")));
  const csp = readFileSync("next.config.ts", "utf8");
  assert.match(csp, /script-src 'self' 'unsafe-inline' https:\/\/challenges\.cloudflare\.com/);
  assert.match(readFileSync("lib/system-health/checks/hardening.ts", "utf8"), /Cloudflare Turnstile: off/);
});
