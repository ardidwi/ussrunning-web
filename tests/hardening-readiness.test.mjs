// D5.x / 7.4 production readiness: seven separate states, read-only probes, never PASS for an
// untested provider or for owner-only evidence; 027 role authority read from the catalog.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";
import { runReadiness, formatReport, READINESS_STATES, STATUS } from "../scripts/production/readiness.mjs";
import { probeResend, probeStorage, corsAllowsUpload } from "../scripts/production/provider-probes.mjs";
import { readRoleAuthority } from "../lib/system-health/role-authority.mjs";
import * as envValidators from "../lib/system-health/env-validators.mjs";
import * as roleAuthority from "../lib/system-health/role-authority.mjs";
import { loader } from "./frontend-loader.mjs";

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
before(async () => migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, await loadMigrations(new URL("../database/migrations/", import.meta.url))));
after(async () => pg.close());

const ENV = {
  DATABASE_URL: "postgresql://dbuser:db-pass-SECRET@db-host-SECRET.example.test/app",
  NEON_AUTH_BASE_URL: "https://auth-host-SECRET.example.test", NEON_AUTH_COOKIE_SECRET: "cookie-SECRET-".padEnd(40, "x"),
  USS_SUPER_ADMIN_EMAIL: "owner@example.test", RESEND_API_KEY: "re_SECRET_value", EMAIL_FROM_ADDRESS: "no-reply@mail.example.test",
  APP_BASE_URL: "https://app.example.test", EVENT_PASS_TOKEN_KEYS: JSON.stringify({ k1: "a".repeat(64) }), EVENT_PASS_TOKEN_KEY_ID: "k1",
  AWS_ENDPOINT_URL_S3: "https://s3-host-SECRET.example.test", AWS_REGION: "us-east-1", AWS_ACCESS_KEY_ID: "AKIASECRETID", AWS_SECRET_ACCESS_KEY: "aws-SECRET-access",
  MEDIA_PUBLIC_BUCKET_NAME: "pub-bucket-secret", MEDIA_PRIVATE_BUCKET_NAME: "priv-bucket-secret", MEDIA_PRIVATE_URL_TTL_SECONDS: "300",
  CRON_SECRET: "cron-SECRET-".padEnd(40, "y"),
};
const passingDeps = (extra = {}) => ({
  migrationStatus: async () => ({ applied: 29, expected: 29, pending: [], latest: "029" }),
  runtimeRead: () => async text => text.includes("to_regprocedure('uss.ensure_member_role(uuid)')")
    ? [{ present: true, definer: true, can_provision: true, guards: 2, direct_writes: false, owner_role: false }]
    : text.includes("routines") ? [{ missing: 0, denied: 0, broad_writes: false }] : [],
  probeResend: async () => ({ status: "PASS", details: ["ok"] }),
  probeStorage: async () => ({ status: "PASS", details: ["ok"] }),
  ...extra,
});

test("seven separate states; owner-evidence states are never PASS, so the command can never claim READY", async () => {
  const result = await runReadiness(ENV, { probes: { resend: true, storage: true }, deps: passingDeps() });
  assert.deepEqual(result.states.map(s => s.id), READINESS_STATES.map(s => s.id));
  assert.equal(result.states.length, 7);
  const by = Object.fromEntries(result.states.map(s => [s.id, s.status]));
  assert.deepEqual(by, { configuration: "PASS", schema: "PASS", "runtime-privileges": "PASS", resend: "PASS", storage: "PASS", "email-delivery": STATUS.PENDING, "e2e-acceptance": STATUS.PENDING });
  assert.equal(result.ready, false);
  assert.equal(result.failed, false);
  const report = formatReport(result);
  assert.match(report, /NOT GO-LIVE READY/);
  assert.doesNotMatch(report, /SECRET|bucket-secret|AKIA/);
});

test("providers are NOT_TESTED unless explicitly probed; probes are never invoked implicitly", async () => {
  let called = 0;
  const deps = passingDeps({ probeResend: async () => { called++; return { status: "PASS", details: [] }; }, probeStorage: async () => { called++; return { status: "PASS", details: [] }; } });
  const result = await runReadiness(ENV, { deps });
  assert.equal(called, 0);
  for (const id of ["resend", "storage"]) assert.equal(result.states.find(s => s.id === id).status, STATUS.NOT_TESTED);
});

test("failures are separated: config, schema, privileges and providers each report their own state", async () => {
  const broken = await runReadiness({ ...ENV, CRON_SECRET: "short", DATABASE_URL: "" }, { probes: { resend: true, storage: true }, deps: passingDeps() });
  const by = Object.fromEntries(broken.states.map(s => [s.id, s]));
  assert.equal(by.configuration.status, "FAIL");
  assert.equal(by.schema.status, "BLOCKED");
  assert.equal(by["runtime-privileges"].status, "BLOCKED");
  assert.equal(by.resend.status, "PASS", "independent of the database");
  assert.equal(broken.failed, true);
  const pending = await runReadiness(ENV, { deps: passingDeps({ migrationStatus: async () => ({ pending: ["029_hardening.sql"], latest: "029" }) }) });
  assert.match(pending.states.find(s => s.id === "schema").details[0], /1 pending migration\(s\): 029_hardening\.sql/);
  const grants = await runReadiness(ENV, { deps: passingDeps({ runtimeRead: () => async text => text.includes("ensure_member_role(uuid)')")
    ? [{ present: true, definer: true, can_provision: false, guards: 1, direct_writes: false, owner_role: false }]
    : text.includes("routines") ? [{ missing: 0, denied: 1, broad_writes: false }] : [] }) });
  const privileges = grants.states.find(s => s.id === "runtime-privileges");
  assert.equal(privileges.status, "FAIL");
  assert.ok(privileges.details.some(d => /lack runtime EXECUTE/.test(d)));
  assert.ok(privileges.details.some(d => /ensure_member_role.*member provisioning would fail/.test(d)));
  assert.ok(privileges.details.some(d => /update guard trigger/.test(d)));
  const thrown = await runReadiness(ENV, { deps: passingDeps({ migrationStatus: async () => { throw new Error("connect postgres://u:SECRET@h/db failed"); } }) });
  assert.doesNotMatch(JSON.stringify(thrown), /SECRET/);
  const probeError = await runReadiness(ENV, { probes: { storage: true }, deps: passingDeps({ probeStorage: async () => { throw new Error("boom"); } }) });
  assert.equal(probeError.states.find(s => s.id === "storage").status, "FAIL");
});

test("Resend probe is read-only and never PASS without a verified sender domain", async () => {
  const client = response => ({ domains: { list: async () => response }, emails: { send: async () => { throw new Error("SEND IS FORBIDDEN"); } } });
  assert.equal((await probeResend(ENV, client({ data: { data: [{ name: "mail.example.test", status: "verified" }] } }))).status, "PASS");
  assert.equal((await probeResend(ENV, client({ data: { data: [{ name: "example.test", status: "verified" }] } }))).status, "PASS", "parent domain covers the subdomain sender");
  assert.equal((await probeResend(ENV, client({ data: { data: [{ name: "mail.example.test", status: "pending" }] } }))).status, "FAIL");
  assert.equal((await probeResend(ENV, client({ data: { data: [{ name: "other.test", status: "verified" }] } }))).status, "FAIL");
  assert.equal((await probeResend(ENV, client({ error: { name: "restricted_api_key" } }))).status, "INCONCLUSIVE");
  assert.equal((await probeResend(ENV, client({ error: { name: "invalid_api_key" } }))).status, "FAIL");
});

test("storage probe sends only HeadBucket and GetBucketCors and evaluates upload CORS", async () => {
  const sent = [];
  const client = (cors, fail = {}) => ({ send: async command => {
    sent.push(command.constructor.name);
    if (fail[command.constructor.name]) throw Object.assign(new Error("x"), { $metadata: { httpStatusCode: fail[command.constructor.name] } });
    return command.constructor.name === "GetBucketCorsCommand" ? { CORSRules: cors } : {};
  } });
  const good = [{ AllowedOrigins: ["https://app.example.test"], AllowedMethods: ["PUT", "GET"], AllowedHeaders: ["content-type"] }];
  assert.equal((await probeStorage(ENV, client(good))).status, "PASS");
  assert.deepEqual([...new Set(sent)].sort(), ["GetBucketCorsCommand", "HeadBucketCommand"]);
  assert.equal((await probeStorage(ENV, client([{ AllowedOrigins: ["https://evil.test"], AllowedMethods: ["PUT"], AllowedHeaders: ["*"] }]))).status, "FAIL");
  assert.equal((await probeStorage(ENV, client(good, { HeadBucketCommand: 403 }))).status, "FAIL");
  assert.equal((await probeStorage(ENV, client(good, { GetBucketCorsCommand: 404 }))).status, "FAIL");
  assert.equal((await probeStorage(ENV, client(good, { GetBucketCorsCommand: 501 }))).status, "INCONCLUSIVE");
  const report = JSON.stringify(await probeStorage(ENV, client(good, { HeadBucketCommand: 404 })));
  assert.doesNotMatch(report, /bucket-secret|s3-host/);
  assert.equal(corsAllowsUpload([{ AllowedOrigins: ["*"], AllowedMethods: ["put"], AllowedHeaders: ["*"] }], "https://x.test"), true);
  assert.equal(corsAllowsUpload([{ AllowedOrigins: ["https://x.test"], AllowedMethods: ["GET"], AllowedHeaders: ["*"] }], "https://x.test"), false);
  assert.equal(corsAllowsUpload(undefined, "https://x.test"), false);
});

test("readiness and probes contain no write or send path", () => {
  const source = readFileSync("scripts/production/readiness.mjs", "utf8") + readFileSync("scripts/production/provider-probes.mjs", "utf8");
  assert.doesNotMatch(source, /PutObject|DeleteObject|CopyObject|PutBucket|emails\.send|batch\.send|\.transaction\(\s*\[|INSERT |UPDATE |DELETE FROM/);
  assert.match(source, /statusOnly: true/);
});

test("027 role authority: provisioning executable and direct mutation blocked for the runtime role", async () => {
  const owner = await readRoleAuthority(query);
  assert.equal(owner.directMutationBlocked, false, "the table owner bypasses the 027 guards");
  assert.ok(owner.problems.some(p => /owns the role tables/.test(p)));
  await query("CREATE ROLE ra_runtime");
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', '"ra_runtime"'));
  const asRuntime = async fn => { await query("SET ROLE ra_runtime"); try { return await fn(); } finally { await query("RESET ROLE"); } };
  assert.deepEqual(await asRuntime(() => readRoleAuthority(query)), { provisioning: true, directMutationBlocked: true, problems: [] });
  // The evidence matches behaviour: provisioning works, direct writes fail.
  const account = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES('ra-1','ra-1@example.test') RETURNING id"))[0].id;
  await asRuntime(async () => {
    assert.equal((await query("SELECT uss.ensure_member_role($1) AS added", [account]))[0].added, true);
    await assert.rejects(query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='super_admin'", [account]), /permission denied/);
  });
  await query("ALTER TABLE uss.account_roles DISABLE TRIGGER account_roles_update_guard");
  try { assert.ok((await asRuntime(() => readRoleAuthority(query))).problems.some(p => /guard trigger/.test(p))); }
  finally { await query("ALTER TABLE uss.account_roles ENABLE TRIGGER account_roles_update_guard"); }
  await query("REVOKE EXECUTE ON FUNCTION uss.ensure_member_role(uuid) FROM ra_runtime");
  const revoked = await asRuntime(() => readRoleAuthority(query));
  assert.equal(revoked.provisioning, false);
  await query("GRANT EXECUTE ON FUNCTION uss.ensure_member_role(uuid) TO ra_runtime");
});

test("System Health registry gains read-only role-authority and abuse-control checks", async () => {
  const hardening = loader({ "../env-validators.mjs": envValidators, "../role-authority.mjs": roleAuthority })("lib/system-health/checks/hardening.ts");
  const fake = rows => ({ env: ENV, read: async () => rows, actor: { id: "x" }, now: new Date() });
  assert.equal((await hardening.abuseControlsCheck.run(fake([]))).state, "failing", "routine missing");
  assert.equal((await hardening.abuseControlsCheck.run(fake([{ executable: true }]))).state, "unknown", "off Vercel: coarse bucket only");
  const onVercel = await hardening.abuseControlsCheck.run({ ...fake([{ executable: true }]), env: { ...ENV, VERCEL: "1" } });
  assert.equal(onVercel.state, "ok");
  assert.ok(onVercel.details.some(d => /Cloudflare Turnstile: off/.test(d)));
  // Turnstile switched on: reported without key values; switched on with a key missing: failing, never silent.
  const withTurnstile = await hardening.abuseControlsCheck.run({ ...fake([{ executable: true }]), env: { ...ENV, VERCEL: "1", USS_TURNSTILE_ENABLED: "true", TURNSTILE_SITE_KEY: "0x4AAAAsitekey", TURNSTILE_SECRET_KEY: "0x4AAAAsecretvalue" } });
  assert.ok(withTurnstile.details.some(d => /Cloudflare Turnstile: on/.test(d)));
  assert.doesNotMatch(JSON.stringify(withTurnstile), /0x4AAAA/);
  const halfOn = await hardening.abuseControlsCheck.run({ ...fake([{ executable: true }]), env: { ...ENV, VERCEL: "1", USS_TURNSTILE_ENABLED: "true" } });
  assert.equal(halfOn.state, "failing");
  assert.match(halfOn.summary, /TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are missing/);
  assert.equal((await hardening.abuseControlsCheck.run({ ...fake([]), env: { ...ENV, DATABASE_URL: "" } })).state, "not_configured");
  const role = await hardening.roleAuthorityCheck.run({ ...fake([]), read: query });
  assert.equal(role.state, "failing", "the PGlite owner connection is not a least-privilege runtime role");
  assert.doesNotMatch(JSON.stringify(role), /SECRET/);
});
