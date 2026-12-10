// Security hardening Phase 2: audit rows for denied (403) and rate-limited (429) requests. PGlite only; no network.
// Verifies field validation (no raw IP/PII), the self-throttle, fail-safe behaviour and the call sites.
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
const audit = load("lib/security/security-audit.ts");
const rows = async (since = "-infinity") => (await pg.query("SELECT actor_account_id,action,entity_type,entity_id,change_summary,request_id,ip_hash FROM uss.audit_logs WHERE entity_type='security' AND created_at > $1::timestamptz ORDER BY created_at,id", [since])).rows;
// audit_logs is append-only (deletes are refused), so each test reads only rows written after its own marker.
const mark = async () => (await pg.query("SELECT clock_timestamp()::text AS t")).rows[0].t;
const DIGEST = "n1:" + "c".repeat(64), REQ = "5f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const base = { kind: "rate_limited", status: 429, scope: "auth.register.domain", code: "RATE_LIMITED", requestId: REQ, networkDigest: DIGEST };

test("denialRow keeps only well-shaped fields and never a raw address", () => {
  assert.deepEqual(audit.denialRow(base), { action: "security.rate_limited", actor: null, summary: { scope: "auth.register.domain", status: 429, code: "RATE_LIMITED" }, requestId: REQ, digest: DIGEST });
  const odd = audit.denialRow({ ...base, actorId: "not-a-uuid", requestId: "x y", networkDigest: "203.0.113.7" });
  assert.equal(odd.actor, null); assert.equal(odd.requestId, null); assert.equal(odd.digest, null, "a raw IP is never stored");
  for (const bad of [{ kind: "other" }, { status: 500 }, { scope: "Bad Scope" }, { scope: "a@b.example" }, { code: "lower" }, { code: "a@b.example" }]) {
    assert.equal(audit.denialRow({ ...base, ...bad }), null, JSON.stringify(bad));
  }
});

test("a denial writes one security audit row with request id and keyed digest only", async () => {
  assert.equal(await audit.recordSecurityDenial(base), "recorded");
  const [row] = await rows();
  assert.equal(row.action, "security.rate_limited"); assert.equal(row.entity_type, "security"); assert.equal(row.entity_id, null);
  assert.equal(row.actor_account_id, null); assert.equal(row.request_id, REQ); assert.equal(row.ip_hash, DIGEST);
  assert.deepEqual(row.change_summary, { scope: "auth.register.domain", status: 429, code: "RATE_LIMITED" });
});

test("the writer throttles itself per kind, scope and network so a flood cannot flood the table", async () => {
  const since = await mark();
  const results = [];
  for (let i = 0; i < 8; i++) results.push(await audit.recordSecurityDenial({ ...base, scope: "auth.login.network" }));
  assert.deepEqual(results, [...Array(5).fill("recorded"), ...Array(3).fill("throttled")]);
  assert.equal(await audit.recordSecurityDenial({ ...base, scope: "auth.login.network", networkDigest: "n1:" + "d".repeat(64) }), "recorded", "another network has its own budget");
  assert.equal(await audit.recordSecurityDenial({ ...base, scope: "auth.forgot.network" }), "recorded", "another scope has its own budget");
  assert.equal((await rows(since)).length, 7);
});

test("audit failures never throw or change the denial, and log no raw values", async () => {
  lines.length = 0;
  failDb = true;
  try { assert.equal(await audit.recordSecurityDenial({ ...base, scope: "auth.reset.network" }), "skipped"); }
  finally { failDb = false; }
  assert.equal(await audit.recordSecurityDenial(base, async () => { throw new Error("write failed"); }, async () => true), "skipped");
  const logged = lines.join("\n");
  assert.match(logged, /security\.denial_audit_unavailable/);
  assert.ok(!logged.includes("postgres://") && !logged.includes(DIGEST), "no secrets or digests in logs");
});

test("enforceRateLimits audits a 429 denial and nothing when allowed", async () => {
  const seen = [];
  const spy = async (d) => { seen.push(d); };
  const key = { kind: "network", hash: "6".repeat(64) };
  assert.deepEqual(await rateLimit.enforceRateLimits([{ scope: "auth.register.network", client: key }], REQ, async () => ({ allowed: true, retryAfterSeconds: 0 }), spy), { allowed: true });
  assert.equal(seen.length, 0);
  const d = await rateLimit.enforceRateLimits([{ scope: "auth.register.network", client: key }, { scope: "auth.register.domain", identity: "x.example" }], REQ,
    async (scope) => ({ allowed: scope !== "auth.register.domain", retryAfterSeconds: 60 }), spy);
  assert.equal(d.allowed, false);
  assert.deepEqual(seen, [{ kind: "rate_limited", status: 429, scope: "auth.register.domain", code: "RATE_LIMITED", requestId: REQ }]);
  assert.ok(!JSON.stringify(seen).includes("x.example"), "the limited identity (email/domain) is never passed to the audit");
});

test("permission and role denials are audited with the actor before the 403 is thrown", () => {
  const src = readFileSync("lib/authz/guards.ts", "utf8");
  assert.match(src, /async function deny\(context: AuthorizedAccount, scope: string\): Promise<never> \{\s*await recordSecurityDenial\(\{ kind: "access_denied", status: 403, scope, code: "INSUFFICIENT_PERMISSION", actorId: context\.account\.id \}\);\s*throw new AuthorizationError\("INSUFFICIENT_PERMISSION"\);/);
  assert.equal((src.match(/return deny\(context, /g) || []).length, 3, "requirePermission, requireAnyPermission and requireRole all audit");
  assert.equal((src.match(/throw new AuthorizationError\("INSUFFICIENT_PERMISSION"\)/g) || []).length, 4, "only invalid-argument guards and deny() throw directly");
});

test("export route: a cross-site request and a 403/429 result are audited; success is not", async () => {
  const since = await mark();
  let next = { ok: false, code: "DATA_RIGHTS_RATE_LIMITED" };
  const route = load("app/api/member/data-export/route.ts", {
    "@/lib/data-rights/data-rights-service": { exportOwnData: async () => { throw Object.assign(new Error("x"), { code: next.code }); } },
    "@/lib/data-rights/data-rights-errors": { dataRightsResult: async () => next },
  });
  const saved = { VERCEL: process.env.VERCEL, S: process.env.NEON_AUTH_COOKIE_SECRET };
  process.env.VERCEL = "1"; process.env.NEON_AUTH_COOKIE_SECRET = "test-cookie-secret-0123456789abcdef";
  try {
    const post = (h) => route.POST(new Request("https://uss.example.test/api/member/data-export", { method: "POST", headers: { "x-real-ip": "203.0.113.7", "x-uss-request-id": REQ, ...h } }));
    assert.equal((await post({ origin: "https://evil.example" })).status, 403);
    assert.equal((await post({ origin: "https://uss.example.test", "sec-fetch-site": "same-origin" })).status, 429);
    next = { ok: false, code: "ACCOUNT_SUSPENDED" };
    assert.equal((await post({ origin: "https://uss.example.test" })).status, 403);
    next = { ok: true, data: { data: {}, filename: "x.json" } };
    assert.equal((await post({ origin: "https://uss.example.test" })).status, 200);
    const got = await rows(since);
    assert.deepEqual(got.map(r => [r.action, r.change_summary.code, r.change_summary.status]),
      [["security.access_denied", "CROSS_SITE_REQUEST", 403], ["security.rate_limited", "DATA_RIGHTS_RATE_LIMITED", 429], ["security.access_denied", "ACCOUNT_SUSPENDED", 403]]);
    assert.ok(got.every(r => r.request_id === REQ && /^n1:[0-9a-f]{64}$/.test(r.ip_hash)));
    assert.ok(!JSON.stringify(got).includes("203.0.113"), "no raw IP");
  } finally {
    if (saved.VERCEL === undefined) delete process.env.VERCEL; else process.env.VERCEL = saved.VERCEL;
    if (saved.S === undefined) delete process.env.NEON_AUTH_COOKIE_SECRET; else process.env.NEON_AUTH_COOKIE_SECRET = saved.S;
  }
});

test("signup_blocked rows keep the domain only (validated), never the address; 403 only", async () => {
  const blocked = { kind: "signup_blocked", status: 403, scope: "auth.provision", code: "DISPOSABLE_EMAIL", domain: "euploading.com", requestId: REQ, networkDigest: DIGEST };
  assert.deepEqual(audit.denialRow(blocked), { action: "security.signup_blocked", actor: null, summary: { scope: "auth.provision", status: 403, code: "DISPOSABLE_EMAIL", domain: "euploading.com" }, requestId: REQ, digest: DIGEST });
  assert.equal(audit.denialRow({ ...blocked, status: 429 }), null, "a block is a 403");
  for (const bad of ["probe@euploading.com", "Euploading.com", "nodot", "a..b.com", "x".repeat(260) + ".com"])
    assert.equal(audit.denialRow({ ...blocked, domain: bad }).summary.domain, undefined, "an unexpected domain shape is dropped: " + bad.slice(0, 30));
  assert.equal(audit.denialRow({ ...base, domain: "x.example" }).summary.domain, undefined, "other kinds never carry a domain");
  assert.equal(await audit.recordSecurityDenial(blocked), "recorded");
  // Read by action rather than by timestamp: a same-microsecond marker must not hide the row.
  const [row] = (await pg.query("SELECT action,request_id,ip_hash,change_summary FROM uss.audit_logs WHERE action='security.signup_blocked'")).rows;
  assert.equal(row.action, "security.signup_blocked"); assert.equal(row.ip_hash, DIGEST); assert.equal(row.request_id, REQ);
  assert.deepEqual(row.change_summary, { scope: "auth.provision", status: 403, code: "DISPOSABLE_EMAIL", domain: "euploading.com" });
  assert.ok(!JSON.stringify(row).includes("@"), "no address in the row");
});
