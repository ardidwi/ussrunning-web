// D5.1 durable rate limiting + bot-protection seam (migration 029). PGlite only; no network.
// Covers limits, sliding window, concurrency, malformed input, spoofed forwarding headers, runtime
// least privilege, fail-closed vs fail-open behaviour, and auth non-disclosure.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";

const require = createRequire(import.meta.url), ts = require("typescript");
const pg = new PGlite({ extensions: { citext, pgcrypto } });
let failDb = false;
const query = async (text, params = []) => { if (failDb) throw Object.assign(new Error("PRIVATE SQL postgres://u:p@host/db"), { code: undefined }); return (await pg.query(text, params)).rows; };
const lines = [];
const modules = new Map();
function load(file, overrides = {}) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file).exports;
  const m = { exports: {} };
  modules.set(file, m);
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const req = s => {
    if (Object.hasOwn(overrides, s)) return overrides[s];
    if (s === "server-only") return {};
    if (s === "@/lib/db") return { query };
    if (s.endsWith(".mjs")) return require(resolve(dirname(file), s));
    if (s.startsWith("@/")) return load(resolve(s.slice(2) + ".ts"), overrides);
    if (s.startsWith(".")) return load(resolve(dirname(file), s + ".ts"), overrides);
    return require(s);
  };
  vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(req, m, m.exports);
  return m.exports;
}
before(async () => migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, await loadMigrations(new URL("../database/migrations/", import.meta.url))));
after(async () => pg.close());

const logger = load("lib/observability/logger.ts");
logger.setLogSink(line => lines.push(line));
const clientKey = load("lib/security/client-key.ts");
const rateLimit = load("lib/security/rate-limit.ts");
const bot = load("lib/security/bot-protection.ts");
const hex = c => c.repeat(64);
const consume = (scope, subject, limit, window) => query("SELECT * FROM uss.consume_rate_limit($1,$2,$3,$4)", [scope, subject, limit, window]).then(r => r[0]);
// Counters live in fixed windows (floor(epoch / window) * window, migration 029). A burst that crosses a
// boundary restarts the per-window count by design (CI run 49739477030 crossed 07:00:00 UTC), so tests that
// expect one window wait until the database clock has at least `marginMs` left in it. Assertions stay exact.
const dbNowMs = async () => Number((await query("SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms"))[0].ms);
async function settleInWindow(windowSeconds, marginMs = 2000) {
  const span = windowSeconds * 1000, left = span - ((await dbNowMs()) % span);
  if (left < marginMs) await new Promise(r => setTimeout(r, left + 50));
}

test("029 routine enforces the limit, counts denied attempts and reports a bounded retry-after", async () => {
  await settleInWindow(3600);
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await consume("test.basic", hex("a"), 3, 3600));
  assert.deepEqual(results.map(r => r.allowed), [true, true, true, false, false]);
  assert.deepEqual(results.map(r => r.hits), [1, 2, 3, 4, 5], "denied attempts are still counted");
  for (const r of results.filter(r => !r.allowed)) assert.ok(r.retry_after_seconds >= 1 && r.retry_after_seconds <= 3600);
  assert.equal((await consume("test.basic", hex("b"), 3, 3600)).allowed, true, "subjects are independent");
  assert.equal((await consume("test.other", hex("a"), 3, 3600)).allowed, true, "scopes are independent");
});

test("sliding window carries the previous window's weight forward", async () => {
  await settleInWindow(3600);
  const start = (await query("SELECT to_timestamp((floor(extract(epoch FROM clock_timestamp()))::bigint/3600)*3600) AS s"))[0].s;
  await query("INSERT INTO uss.rate_limit_counters VALUES('test.slide',$1,$2::timestamptz-interval '1 hour',10,$2::timestamptz+interval '1 hour')", [hex("c"), start]);
  // The previous window was full; only the elapsed fraction of this window has been "forgiven".
  const first = await consume("test.slide", hex("c"), 10, 3600);
  const elapsed = (Date.now() - new Date(start).getTime()) / 3600000;
  assert.equal(first.allowed, 10 * (1 - elapsed) + 1 <= 10);
});

test("concurrent callers for one subject are counted exactly once each", async () => {
  await settleInWindow(600);
  const results = await Promise.all(Array.from({ length: 40 }, () => consume("test.race", hex("d"), 10, 600)));
  assert.equal(results.filter(r => r.allowed).length, 10);
  assert.deepEqual(results.map(r => r.hits).sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
  assert.equal((await query("SELECT hits FROM uss.rate_limit_counters WHERE scope='test.race'"))[0].hits, 40);
});

test("a burst that straddles a window boundary still allows exactly the limit and loses no hit", async () => {
  // Start just before a 2 s boundary so the burst lands in two windows; the sliding estimate carries the
  // first window's hits forward, so the limit holds across the boundary and every call is counted once.
  const span = 2000, now = await dbNowMs(), target = now - (now % span) + 2 * span - 15;
  const wait = Math.max(0, target - (await dbNowMs()) - 40);
  await new Promise(r => setTimeout(r, wait));
  while ((await dbNowMs()) < target) { /* spin on the database clock */ }
  const results = await Promise.all(Array.from({ length: 40 }, () => consume("test.edge", hex("9"), 10, 2)));
  assert.equal(results.filter(r => r.allowed).length, 10);
  const rows = await query("SELECT hits FROM uss.rate_limit_counters WHERE scope='test.edge'");
  assert.equal(rows.reduce((n, r) => n + r.hits, 0), 40);
});

test("malformed policy and subject input is rejected before any write", async () => {
  const before = (await query("SELECT count(*)::int n FROM uss.rate_limit_counters"))[0].n;
  for (const args of [
    ["Bad Scope", hex("e"), 1, 60], ["", hex("e"), 1, 60], [null, hex("e"), 1, 60], ["x".repeat(65), hex("e"), 1, 60],
    ["test.bad", "not-a-hash", 1, 60], ["test.bad", "A".repeat(64), 1, 60], ["test.bad", null, 1, 60],
    ["test.bad", hex("e"), 0, 60], ["test.bad", hex("e"), 100001, 60], ["test.bad", hex("e"), 1, 0], ["test.bad", hex("e"), 1, 86401],
    ["test.bad'; DROP TABLE uss.accounts;--", hex("e"), 1, 60],
  ]) await assert.rejects(consume(...args), /Invalid rate limit policy/, JSON.stringify(args));
  assert.equal((await query("SELECT count(*)::int n FROM uss.rate_limit_counters"))[0].n, before);
});

test("expired counters are cleaned up opportunistically and boundedly", async () => {
  const count = async () => (await query("SELECT count(*)::int n FROM uss.rate_limit_counters WHERE scope='test.old'"))[0].n;
  for (let i = 0; i < 30; i++) await query("INSERT INTO uss.rate_limit_counters VALUES('test.old',encode(sha256(convert_to($1,'UTF8')),'hex'),now()-interval '3 days',1,now()-interval '1 day')", [String(i)]);
  assert.equal(await count(), 30);
  await consume("test.cleanup", hex("f"), 5, 60);
  assert.equal(await count(), 10, "at most 20 expired rows per call");
  await consume("test.cleanup", hex("f"), 5, 60);
  assert.equal(await count(), 0);
});

test("runtime role can only EXECUTE the routine: no read, write or reset of counters", async () => {
  await query("CREATE ROLE rl_runtime");
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', '"rl_runtime"'));
  await query("SET ROLE rl_runtime");
  try {
    assert.equal((await consume("test.runtime", hex("1"), 2, 60)).allowed, true);
    for (const statement of [
      "SELECT * FROM uss.rate_limit_counters",
      "DELETE FROM uss.rate_limit_counters",
      "UPDATE uss.rate_limit_counters SET hits=1",
      "INSERT INTO uss.rate_limit_counters VALUES('x',repeat('a',64),now(),1,now()+interval '1 minute')",
    ]) await assert.rejects(query(statement), /permission denied/, statement);
  } finally { await query("RESET ROLE"); }
  const readiness = load("lib/system-health/checks/platform.ts");
  assert.ok(readiness.MIGRATION_MARKERS.some(m => m.version === "029"));
});

test("client key: forwarding headers are never trusted; only Vercel's x-real-ip on Vercel", () => {
  const env = { VERCEL: "1", NEON_AUTH_COOKIE_SECRET: "s".repeat(40) };
  const h = values => new Headers(values);
  const real = clientKey.resolveClientKey(h({ "x-real-ip": "203.0.113.7" }), env);
  assert.equal(real.kind, "network");
  assert.match(real.hash, /^[0-9a-f]{64}$/);
  assert.ok(!real.hash.includes("203"), "raw address never appears");
  // Spoofed forwarding headers change nothing.
  for (const spoof of [
    { "x-forwarded-for": "1.1.1.1", "x-real-ip": "203.0.113.7" },
    { "x-real-ip": "203.0.113.7", forwarded: "for=9.9.9.9", "cf-connecting-ip": "8.8.8.8", "true-client-ip": "7.7.7.7", "x-client-ip": "6.6.6.6" },
  ]) assert.equal(clientKey.resolveClientKey(h(spoof), env).hash, real.hash);
  const coarse = clientKey.resolveClientKey(h({}), env);
  assert.equal(coarse.kind, "coarse");
  for (const value of ["1.1.1.1, 2.2.2.2", "not-an-ip", "999.1.1.1", "", " ", "1.1.1.1\r\nx-evil: 1", "a".repeat(100)])
    assert.equal(clientKey.resolveClientKey(h({ "x-real-ip": value.replace(/[\r\n]/g, "") }), env).kind, "coarse", value);
  // Off Vercel every header is ignored and all callers share one coarse bucket.
  for (const headers of [{ "x-real-ip": "203.0.113.7" }, { "x-forwarded-for": "203.0.113.7" }, {}])
    assert.deepEqual(clientKey.resolveClientKey(h(headers), { NEON_AUTH_COOKIE_SECRET: env.NEON_AUTH_COOKIE_SECRET }), coarse);
  assert.equal(clientKey.resolveClientKey(null, env).kind, "coarse");
});

test("client key: IPv6 buckets by /64, IPv4-mapped equals IPv4, and the key is secret-derived", () => {
  const n = clientKey.normalizeClientAddress;
  assert.equal(n("2001:db8:1:2:aaaa::1"), n("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"));
  assert.notEqual(n("2001:db8:1:2::1"), n("2001:db8:1:3::1"));
  assert.equal(n("::ffff:198.51.100.4"), n("198.51.100.4"));
  assert.equal(n("::ffff:c633:6404"), "v4:198.51.100.4");
  for (const bad of ["1:2:3:4:5:6:7:8:9", "::1::2", "gggg::1", "1.2.3", null, undefined, 42]) assert.equal(n(bad), null, String(bad));
  const a = clientKey.subjectHash("client-network", "v4:1.2.3.4", { NEON_AUTH_COOKIE_SECRET: "x".repeat(40) });
  const b = clientKey.subjectHash("client-network", "v4:1.2.3.4", { NEON_AUTH_COOKIE_SECRET: "y".repeat(40) });
  assert.notEqual(a, b, "unkeyed IPv4 hashes would be brute-forceable");
  assert.notEqual(clientKey.subjectHash("a", "bc"), clientKey.subjectHash("ab", "c"), "namespaces are separated");
});

test("enforceRateLimits: coarse ceiling, first denial wins, generic decision, sanitized logs", async () => {
  lines.length = 0;
  const calls = [];
  const store = async (scope, subject, limit, windowSeconds) => { calls.push({ scope, subject, limit, windowSeconds }); return { allowed: scope !== "auth.login.account", retryAfterSeconds: 42.2 }; };
  const coarse = { kind: "coarse", hash: hex("9") };
  const decision = await rateLimit.enforceRateLimits([
    { scope: "auth.login.network", client: coarse },
    { scope: "auth.login.account", identity: "Victim@Example.com" },
    { scope: "auth.register.network", client: coarse },
  ], "gen:test-request-0001", store);
  assert.deepEqual(decision, { allowed: false, reason: "limited", scope: "auth.login.account", retryAfterSeconds: 43 });
  assert.equal(calls.length, 2, "stops at the first denial");
  assert.equal(calls[0].limit, rateLimit.RATE_LIMIT_POLICIES["auth.login.network"].coarseLimit);
  assert.equal(calls[1].subject, rateLimit.identitySubject("auth.login.account", " victim@example.com "), "identity is normalized");
  assert.match(calls[1].subject, /^[0-9a-f]{64}$/);
  const log = lines.join("\n");
  assert.match(log, /"event":"security.rate_limited"/);
  assert.match(log, /"requestId":"gen:test-request-0001"/);
  assert.doesNotMatch(log, /victim|example\.com|[0-9a-f]{64}/i);
});

test("failure behaviour: closed policies deny, the provider pass-through fails open", async () => {
  lines.length = 0;
  const broken = async () => { throw Object.assign(new Error("connect ECONNREFUSED postgres://admin:hunter2@db.internal/uss"), { code: "ECONNREFUSED" }); };
  const key = { kind: "network", hash: hex("8") };
  assert.deepEqual(await rateLimit.enforceRateLimits([{ scope: "auth.login.network", client: key }], null, broken),
    { allowed: false, reason: "unavailable", scope: "auth.login.network", retryAfterSeconds: 60 });
  assert.deepEqual(await rateLimit.enforceRateLimits([{ scope: "auth.provider.network", client: key }], null, broken), { allowed: true });
  for (const [scope, policy] of Object.entries(rateLimit.RATE_LIMIT_POLICIES)) assert.equal(policy.failure, scope === "auth.provider.network" ? "open" : "closed", scope);
  assert.doesNotMatch(lines.join("\n"), /hunter2|db\.internal|ECONNREFUSED postgres/);
  assert.match(lines.join("\n"), /"event":"security.rate_limit_unavailable"/);
});

test("database-backed limiter end to end, including a database outage", async () => {
  const key = { kind: "network", hash: hex("7") };
  const policy = rateLimit.RATE_LIMIT_POLICIES["auth.forgot.account"];
  const checks = [{ scope: "auth.forgot.account", identity: "someone@example.test" }];
  for (let i = 0; i < policy.limit; i++) assert.equal((await rateLimit.enforceRateLimits(checks)).allowed, true);
  const denied = await rateLimit.enforceRateLimits(checks);
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, "limited");
  failDb = true;
  try {
    assert.equal((await rateLimit.enforceRateLimits([{ scope: "newsletter.network", client: key }])).reason, "unavailable");
    assert.equal((await rateLimit.enforceRateLimits([{ scope: "auth.provider.network", client: key }])).allowed, true);
  } finally { failDb = false; }
  const stored = await query("SELECT scope,subject_hash FROM uss.rate_limit_counters WHERE scope LIKE 'auth.%' OR scope LIKE 'newsletter.%'");
  assert.ok(stored.length > 0);
  assert.ok(!JSON.stringify(stored).includes("someone"), "only digests are stored");
});

test("auth flow: limits map to generic codes and never disclose account existence", async () => {
  const flow = load("lib/auth/flow-service.ts", { "./server": {}, "./cutover-account": {}, "./verification-actions": {}, "./email-verification": {} });
  const account = { id: "id", email: "member@example.test", status: "active", emailVerifiedAt: "2026-01-01T00:00:00Z" };
  const form = values => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, String(v)); return f; };
  const deps = extra => ({ configured: () => true, login: async () => ({ data: { user: { id: "p" } } }), signup: async () => ({ data: { user: { id: "p" } } }), account: async () => account, consent: async () => {}, resend: async () => ({ ok: true, code: "VERIFICATION_ISSUED" }), verify: async () => ({ ok: true, code: "VERIFICATION_SUCCESS" }), forgot: async () => ({ data: { status: true } }), reset: async () => ({ data: { status: true } }), ...extra });
  const seen = [];
  const limited = deps({ rateLimit: async (operation, email) => { seen.push([operation, email]); return { allowed: false, reason: "limited", scope: "auth.login.account", retryAfterSeconds: 30 }; }, login: async () => { throw new Error("provider must not be called"); } });
  assert.deepEqual(await flow.executeAuthFlow("login", form({ email: " Member@Example.test ", password: "safe-password-123" }), undefined, limited), { state: "error", code: "RATE_LIMITED", retryAfterSeconds: 30 });
  assert.deepEqual(seen, [["login", "member@example.test"]]);
  const outage = deps({ rateLimit: async () => ({ allowed: false, reason: "unavailable", scope: "auth.login.network", retryAfterSeconds: 60 }) });
  assert.deepEqual(await flow.executeAuthFlow("login", form({ email: "a@example.test", password: "safe-password-123" }), undefined, outage), { state: "error", code: "AUTH_UNAVAILABLE" });
  // Malformed input is rejected before the limiter (no bucket is consumed for garbage).
  seen.length = 0;
  assert.equal((await flow.executeAuthFlow("login", form({ email: "x", password: "y", extra: "z" }), undefined, limited)).code, "VALIDATION_ERROR");
  assert.equal(seen.length, 0);
  // Forgot password: unknown and known emails are indistinguishable, including under a limit.
  const allow = { rateLimit: async () => ({ allowed: true }) };
  process.env.APP_BASE_URL = "https://app.example.test";
  try {
    const known = await flow.executeAuthFlow("forgot", form({ email: "member@example.test" }), undefined, deps(allow));
    const unknown = await flow.executeAuthFlow("forgot", form({ email: "nobody@example.test" }), undefined, deps({ ...allow, forgot: async () => ({ error: { code: "USER_NOT_FOUND", status: 400 } }) }));
    assert.deepEqual(known, unknown);
    assert.deepEqual(known, { state: "recovery_sent" });
  } finally { delete process.env.APP_BASE_URL; }
  // Wrong password and unknown account produce the same public code.
  const wrong = await flow.executeAuthFlow("login", form({ email: "member@example.test", password: "safe-password-123" }), undefined, deps({ ...allow, login: async () => ({ error: { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 } }) }));
  assert.deepEqual(wrong, { state: "error", code: "INVALID_CREDENTIALS" });
  // Bucket selection per operation.
  const key = { kind: "network", hash: hex("6") };
  assert.deepEqual(flow.authRateLimitChecks("login", key, "e").map(c => c.scope), ["auth.login.network", "auth.login.account"]);
  assert.deepEqual(flow.authRateLimitChecks("forgot", key, "e").map(c => c.scope), ["auth.forgot.network", "auth.forgot.account"]);
  // Sign-up: per network, per email domain (shared mailbox providers get the wide bucket), per address.
  assert.deepEqual(flow.authRateLimitChecks("register", key, "e").map(c => c.scope), ["auth.register.network", "auth.register.account"]);
  assert.deepEqual(flow.authRateLimitChecks("register", key, "a@burst-domain.example").map(c => [c.scope, c.identity ?? null]),
    [["auth.register.network", null], ["auth.register.domain", "burst-domain.example"], ["auth.register.account", "a@burst-domain.example"]]);
  assert.deepEqual(flow.authRateLimitChecks("register", key, "A@Gmail.com.").map(c => [c.scope, c.identity ?? null]),
    [["auth.register.network", null], ["auth.register.domain.common", "gmail.com"], ["auth.register.account", "A@Gmail.com."]]);
  assert.deepEqual(flow.authRateLimitChecks("register", key).map(c => c.scope), ["auth.register.network"]);
  assert.deepEqual(flow.authRateLimitChecks("reset", key).map(c => c.scope), ["auth.reset.network"]);
  assert.deepEqual(flow.authRateLimitChecks("resend", key).map(c => c.scope), ["auth.resend.network"]);
  assert.deepEqual(flow.authRateLimitChecks("verify", key), []);
});

test("the 009 verification quota and the 30/minute lookup quota are preserved, not re-implemented", () => {
  const limiter = readFileSync("lib/security/rate-limit.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(limiter, /members\.lookup|issue_email_verification|check_in_scan_limits/);
  assert.match(readFileSync("lib/member/identity-repository.ts", "utf8"), /action IN \('member\.barcode\.looked_up','member\.id\.looked_up'\)\s+AND created_at>statement_timestamp\(\)-interval '1 minute'\s+AND created_at>clock_timestamp\(\)-interval '1 minute'\)>=30/);
  assert.match(readFileSync("lib/auth/email-verification.ts", "utf8"), /uss\.issue_email_verification\(\$1::uuid,\$2,\$3,\$4,\$5,\$6\)/);
  const sql = readFileSync("database/migrations/029_hardening.sql", "utf8");
  assert.doesNotMatch(sql, /email_verification_tokens|audit_logs|check_in_scan_limits/, "029 does not touch existing quota storage");
});

test("bot protection: honeypot and minimum time are silent signals; verifier seam fails open on outage", async () => {
  const key = { kind: "coarse", hash: hex("5") };
  const f = values => { const d = new FormData(); for (const [k, v] of Object.entries(values)) d.set(k, v); return d; };
  const now = 1_800_000_000_000;
  assert.equal(bot.inspectFormSignals(f({ email: "a@b.co" }), now), "ok", "no timing data is not evidence");
  assert.equal(bot.inspectFormSignals(f({ website: "" }), now), "ok");
  assert.equal(bot.inspectFormSignals(f({ website: "http://spam" }), now), "honeypot");
  assert.equal(bot.inspectFormSignals(f({ formStartedAt: String(now - 200) }), now), "too_fast");
  assert.equal(bot.inspectFormSignals(f({ formStartedAt: String(now - 5000) }), now), "ok");
  assert.equal(bot.inspectFormSignals(f({ formStartedAt: String(now + 600_000) }), now), "ok", "clock skew is not evidence");
  assert.equal(bot.inspectFormSignals(f({ formStartedAt: "abc" }), now), "ok");
  assert.equal((await bot.assessSubmission(f({}), "newsletter", key)).human, true, "default verifier is a no-op");
  const verifier = verdict => ({ id: "fake", verify: async () => { if (verdict === "throw") throw new Error("down"); return verdict; } });
  assert.equal((await bot.assessSubmission(f({}), "x", key, verifier("fail"))).human, false);
  assert.equal((await bot.assessSubmission(f({}), "x", key, verifier("unavailable"))).human, true);
  assert.equal((await bot.assessSubmission(f({}), "x", key, verifier("throw"))).human, true);
  assert.equal(bot.configuredBotVerifier().id, "none", "no external provider is provisioned");
});

test("newsletter action: bots are dropped silently, per-email limit applies before any write", async () => {
  const actions = load("app/newsletter-actions.ts");
  const count = async email => (await query("SELECT count(*)::int n FROM uss.newsletter_subscriptions WHERE email=$1", [email]))[0].n;
  const form = (values) => { const d = new FormData(); for (const [k, v] of Object.entries(values)) d.set(k, v); return d; };
  await actions.subscribeNewsletter(form({ email: "bot@example.test", consent: "on", website: "filled" }));
  await actions.subscribeNewsletter(form({ email: "bot@example.test", consent: "on", formStartedAt: String(Date.now()) }));
  assert.equal(await count("bot@example.test"), 0, "bot signals never write");
  // Scripted server-action calls with a non-FormData argument end silently instead of a 500.
  for (const bad of [undefined, null, "email=x@example.test", { email: "x@example.test", get: 1 }, [["email", "x@example.test"]]]) {
    assert.equal(await actions.subscribeNewsletter(bad), undefined);
  }
  assert.equal(await count("x@example.test"), 0, "malformed calls never write");
  for (let i = 0; i < 3; i++) await actions.subscribeNewsletter(form({ email: "Human@Example.test", consent: "on" }));
  assert.equal(await count("human@example.test"), 1);
  await assert.rejects(actions.subscribeNewsletter(form({ email: "human@example.test", consent: "on" })), /RATE_LIMITED/);
  failDb = true;
  try { await assert.rejects(actions.subscribeNewsletter(form({ email: "new@example.test", consent: "on" })), /NEWSLETTER_UNAVAILABLE/); }
  finally { failDb = false; }
  assert.equal(await count("new@example.test"), 0, "fails closed");
});

test("D5.5: 029 list indexes exist and the lookup quota's added bound is index-eligible without changing results", async () => {
  const names = (await query("SELECT indexname FROM pg_indexes WHERE schemaname='uss' AND indexname IN ('notification_v1_list_idx','stories_managed_recent_idx','rate_limit_counters_expiry_idx') ORDER BY 1")).map(r => r.indexname);
  assert.deepEqual(names, ["notification_v1_list_idx", "rate_limit_counters_expiry_idx", "stories_managed_recent_idx"]);
  const plan = async sql => { await query("SET enable_seqscan=off"); try { return JSON.stringify((await query("EXPLAIN (FORMAT JSON) " + sql, [hex("0").slice(0, 8) + "-0000-4000-8000-000000000000"]))[0]["QUERY PLAN"]); } finally { await query("RESET enable_seqscan"); } };
  const base = "SELECT count(*) FROM uss.audit_logs WHERE actor_account_id=$1::uuid AND action IN ('member.barcode.looked_up','member.id.looked_up') AND created_at>clock_timestamp()-interval '1 minute'";
  assert.doesNotMatch(await plan(base), /"Index Cond":"[^"]*created_at/, "a volatile bound cannot drive the index");
  assert.match(await plan(base.replace("AND created_at>clock", "AND created_at>statement_timestamp()-interval '1 minute' AND created_at>clock")), /"Index Cond":"[^"]*created_at/);
  // Same rows either way: statement_timestamp() <= clock_timestamp(), so the added bound is implied.
  const actor = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES('q-1','q-1@example.test') RETURNING id"))[0].id;
  for (const age of [5, 30, 59, 61, 120, 3600]) await query("INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,created_at) VALUES($1,'member.id.looked_up','member_profile',clock_timestamp()-make_interval(secs=>$2))", [actor, age]);
  const count = async sql => (await query(sql.replace("$1::uuid", "'" + actor + "'::uuid")))[0].count;
  assert.equal(await count(base), await count(base.replace("AND created_at>clock", "AND created_at>statement_timestamp()-interval '1 minute' AND created_at>clock")));
});
