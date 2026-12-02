// Owner requirement 4: read-only System Health (Super Admin). PGlite + synthetic env; no network,
// no writes by checks, no secret/hostname disclosure, never "ok" without evidence.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readRuntimePrivileges } from "../lib/system-health/runtime-privileges.mjs";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";

const require = createRequire(import.meta.url), ts = require("typescript"), pg = new PGlite({ extensions: { citext, pgcrypto } });
let current = null;
const statements = [];
const query = async (text, params = []) => { statements.push(text); return (await pg.query(text, params)).rows; };
const modules = new Map();
function load(file) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file).exports;
  const m = { exports: {} };
  modules.set(file, m);
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const req = s => {
    if (s === "server-only") return {};
    if (s === "@/lib/db") return { query, getSql: () => ({}) };
    if (s === "./account-provisioning") return { getCurrentAccount: async () => current };
    if (s.endsWith(".mjs")) return require(resolve(dirname(file), s));
    if (s.startsWith("@/")) return load(resolve(s.slice(2) + ".ts"));
    if (s.startsWith(".")) return load(resolve(dirname(file), s + ".ts"));
    return require(s);
  };
  vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(req, m, m.exports);
  return m.exports;
}
const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));
before(async () => migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, migrations));
after(async () => pg.close());
const service = load("lib/system-health/service.ts");
const registry = load("lib/system-health/registry.ts");
const platform = load("lib/system-health/checks/platform.ts");

// Values that must never appear in the report.
const ENV = {
  DATABASE_URL: "postgresql://dbuser:db-pass-SECRET@db-host-SECRET.example.test/app",
  NEON_AUTH_BASE_URL: "https://auth-host-SECRET.example.test",
  NEON_AUTH_COOKIE_SECRET: "cookie-SECRET-".padEnd(40, "x"),
  USS_SUPER_ADMIN_EMAIL: "owner-SECRET@example.test",
  RESEND_API_KEY: "re_SECRET_value",
  EMAIL_FROM_ADDRESS: "from-SECRET@example.test",
  APP_BASE_URL: "https://app-host-SECRET.example.test",
  EVENT_PASS_TOKEN_KEYS: JSON.stringify({ keySECRET: "a".repeat(64) }),
  EVENT_PASS_TOKEN_KEY_ID: "keySECRET",
  AWS_ENDPOINT_URL_S3: "https://s3-host-SECRET.example.test",
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "AKIASECRET",
  AWS_SECRET_ACCESS_KEY: "aws-SECRET-access",
  MEDIA_PUBLIC_BUCKET_NAME: "bucket-public-secret",
  MEDIA_PRIVATE_BUCKET_NAME: "bucket-private-secret",
  MEDIA_PRIVATE_URL_TTL_SECONDS: "300",
  CRON_SECRET: "cron-SECRET-".padEnd(40, "y"),
};
async function account(status = "active", role = "member") {
  const a = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,CASE WHEN $3<>'pending_verification' THEN now() END) RETURNING *", [randomUUID(), randomUUID() + "@example.test", status]))[0];
  if (role !== "member") await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, role]);
  return { id: a.id, email: a.email, status: a.status, emailVerifiedAt: a.email_verified_at };
}
const byId = report => Object.fromEntries(report.results.map(r => [r.id, r]));
const asRoot = async () => (current = await account("active", "super_admin"));

test("System Health is Super Admin only and read-only", async () => {
  for (const who of [null, await account("active", "member"), await account("active", "admin"), await account("suspended", "super_admin"), await account("pending_verification", "super_admin")]) {
    current = who;
    await assert.rejects(service.readSystemHealth(ENV), error => error.code === "SYSTEM_HEALTH_FORBIDDEN");
  }
  await asRoot();
  statements.length = 0;
  await service.readSystemHealth(ENV);
  const checkSql = statements.filter(text => !/FROM uss\.accounts a LEFT JOIN uss\.account_roles/.test(text));
  assert.ok(checkSql.length > 0);
  for (const text of checkSql) assert.doesNotMatch(text.replace(/'(?:''|[^'])*'/g, ""), /\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|CREATE|DROP|GRANT)\b/i, text);
});

test("report never discloses configuration values, hostnames, buckets or keys", async () => {
  await asRoot();
  for (const env of [ENV, { ...ENV, DATABASE_URL: "mysql://db-host-SECRET", APP_BASE_URL: "http://app-host-SECRET.example.test/x", EVENT_PASS_TOKEN_KEYS: JSON.stringify({ keySECRET: "short" }) }, {}]) {
    const json = JSON.stringify(await service.readSystemHealth(env));
    for (const value of [...Object.values(ENV), ...Object.values(env)]) {
      if (value.length > 4 && !/^\d+$/.test(value) && value !== "us-east-1") assert.ok(!json.includes(value), "leaked a configured value");
    }
    assert.doesNotMatch(json, /example\.test|postgresql:|mysql:|AKIA|bucket-|keySECRET|-host-/);
  }
});

test("missing configuration is not_configured and names variables only", async () => {
  await asRoot();
  const r = byId(await service.readSystemHealth({}));
  assert.equal(r.configuration.state, "not_configured");
  assert.ok(r.configuration.details.includes("CRON_SECRET"));
  for (const id of ["database", "migration-ledger", "runtime-privileges", "authentication", "resend-configuration", "email-provider", "storage-public", "storage-private", "scheduler"]) assert.equal(r[id].state, "not_configured", id);
  assert.equal(r["email-delivery"].state, "unknown");
  assert.equal(r.migrations.state, "ok");
});

test("valid configuration alone never makes a runtime capability ok", async () => {
  await asRoot();
  const r = byId(await service.readSystemHealth(ENV));
  assert.equal(r.configuration.state, "ok");
  assert.equal(r.database.state, "ok");
  assert.equal(r.authentication.state, "ok", "proved by the signed-in session");
  assert.equal(r.authentication.evidence, "runtime");
  for (const id of ["email-provider", "email-delivery", "storage-public", "storage-private", "scheduler", "operational-acceptance"]) assert.equal(r[id].state, "unknown", id);
  const invalid = byId(await service.readSystemHealth({ ...ENV, CRON_SECRET: "short", NEON_AUTH_BASE_URL: "http://plain.example" }));
  assert.equal(invalid.configuration.state, "failing");
  assert.equal(invalid.scheduler.state, "failing");
  assert.equal(invalid.authentication.state, "failing");
});

test("provider acceptance, delivery, storage and scheduler states come from real records only", async () => {
  const root = await asRoot();
  await query("INSERT INTO uss.notification_deliveries(notification_type,account_id,recipient,idempotency_key,provider,status,provider_message_id,sent_at) VALUES('account.verify_email',$1,$2,$3,'resend','sent','msg-1',now()-interval '1 hour')", [root.id, root.email, randomUUID()]);
  let r = byId(await service.readSystemHealth(ENV));
  assert.equal(r["email-provider"].state, "ok");
  assert.ok(r["email-provider"].lastEvidenceAt);
  assert.equal(r["email-delivery"].state, "unknown", "acceptance is not delivery");
  await query("INSERT INTO uss.notification_deliveries(notification_type,account_id,recipient,idempotency_key,provider,status,failed_at) VALUES('account.verify_email',$1,$2,$3,'resend','failed',now())", [root.id, root.email, randomUUID()]);
  r = byId(await service.readSystemHealth(ENV));
  assert.equal(r["email-provider"].state, "failing");
  await query("INSERT INTO uss.notification_deliveries(notification_type,account_id,recipient,idempotency_key,provider,status,delivered_at) VALUES('account.verify_email',$1,$2,$3,'resend','delivered',now())", [root.id, root.email, randomUUID()]);
  const receipt = byId(await service.readSystemHealth(ENV))["email-delivery"];
  assert.equal(receipt.state, "unknown", "provider delivery does not prove owner inbox receipt");
  assert.ok(receipt.lastEvidenceAt);

  const id = randomUUID();
  await query("INSERT INTO uss.media_assets(id,storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose) VALUES($1,'memory-test',$2,'image/webp',1,1,1,$3,'member_avatar')", [id, "member-avatars/" + id + ".webp", root.id]);
  assert.equal(byId(await service.readSystemHealth(ENV))["storage-private"].lastEvidenceAt, null, "test storage provider is not evidence");
  const real = randomUUID();
  await query("INSERT INTO uss.media_assets(id,storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose) VALUES($1,'neon-s3',$2,'image/webp',1,1,1,$3,'member_avatar')", [real, "member-avatars/" + real + ".webp", root.id]);
  const storage = byId(await service.readSystemHealth(ENV));
  assert.equal(storage["storage-private"].state, "unknown");
  assert.ok(storage["storage-private"].lastEvidenceAt);
  assert.equal(storage["storage-public"].lastEvidenceAt, null);

  await query("INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary) VALUES(NULL,'event_pass.issued','event_pass',$1,'{\"initiator\":\"system\"}')", [randomUUID()]);
  assert.equal(byId(await service.readSystemHealth(ENV)).scheduler.state, "ok");
  const member = await account();
  const event = (await query("INSERT INTO uss.events(slug,title,starts_at,status) VALUES($1,'Backlog',now()+interval '2 days','registration_open') RETURNING id", [randomUUID()]))[0];
  const reg = (await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'waitlisted') RETURNING id", [event.id, member.id]))[0];
  await query("UPDATE uss.notification_deliveries SET next_attempt_at=now()-interval '2 hours' WHERE registration_id=$1", [reg.id]).catch(() => null);
  await query("ALTER TABLE uss.notification_deliveries DISABLE TRIGGER USER");
  await query("UPDATE uss.notification_deliveries SET queued_at=now()-interval '2 hours',next_attempt_at=NULL WHERE registration_id=$1", [reg.id]);
  await query("ALTER TABLE uss.notification_deliveries ENABLE TRIGGER USER");
  const scheduler = byId(await service.readSystemHealth(ENV)).scheduler;
  assert.equal(scheduler.state, "failing");
  assert.match(scheduler.summary, /waited more than 30 minutes/);
});

test("migration status uses schema markers; a missing migration is failing, never ok", async () => {
  await asRoot();
  const files = readdirSync("database/migrations").filter(f => /^\d{3}_.*\.sql$/.test(f)).sort();
  assert.equal(platform.REPO_LATEST_MIGRATION, files.at(-1).slice(0, 3), "REPO_LATEST_MIGRATION matches the repository");
  assert.equal(platform.MIGRATION_MARKERS.at(-1).version, platform.REPO_LATEST_MIGRATION);
  const ok = byId(await service.readSystemHealth(ENV)).migrations;
  assert.equal(ok.state, "ok", ok.summary);
  assert.equal(byId(await service.readSystemHealth(ENV))["migration-ledger"].state, "ok");
  await query("ALTER FUNCTION uss.publish_email_copy(uuid,text,integer,jsonb) RENAME TO publish_email_copy_hidden");
  try {
    const missing = byId(await service.readSystemHealth(ENV)).migrations;
    assert.equal(missing.state, "failing");
    assert.match(missing.summary, new RegExp(`applied through 027; repository expects ${platform.REPO_LATEST_MIGRATION}`));
  } finally {
    await query("ALTER FUNCTION uss.publish_email_copy_hidden(uuid,text,integer,jsonb) RENAME TO publish_email_copy");
  }
});

test("registry is the single pluggable source; failures and timeouts degrade to unknown", async () => {
  const ids = registry.HEALTH_CHECKS.map(check => check.id);
  assert.equal(new Set(ids).size, ids.length, "unique ids");
  assert.deepEqual(ids, ["configuration", "database", "migrations", "migration-ledger", "runtime-privileges", "role-authority", "authentication", "resend-configuration", "email-provider", "email-delivery", "storage-public", "storage-private", "scheduler", "abuse-controls", "operational-acceptance"]);
  const context = { env: ENV, read: async () => { throw new Error("PRIVATE DB DETAIL"); }, actor: { id: "x" }, now: new Date() };
  const slow = { id: "slow", label: "Slow", area: "security", run: () => new Promise(() => {}) };
  const results = await registry.runHealthChecks([...registry.HEALTH_CHECKS, slow], context, 50);
  // With a failing database, only configuration-derived checks may still be ok.
  for (const result of results) if (result.state === "ok") assert.ok(["configuration", "authentication", "resend-configuration"].includes(result.id), result.id);
  const map = Object.fromEntries(results.map(r => [r.id, r]));
  assert.equal(map.slow.state, "unknown");
  assert.match(map.slow.summary, /did not finish/);
  assert.equal(map["email-provider"].state, "unknown");
  assert.equal(map.database.state, "failing");
  assert.ok(!JSON.stringify(results).includes("PRIVATE DB DETAIL"));
});

test("readiness CLI and System Health share one validator module (no copies)", () => {
  const readiness = readFileSync("scripts/production/readiness.mjs", "utf8");
  assert.match(readiness, /from '\.\.\/\.\.\/lib\/system-health\/env-validators\.mjs'/);
  assert.doesNotMatch(readiness, /function validUrl|function validEmail|const REQUIRED/);
  assert.match(readiness, /readRuntimePrivileges/);
  const permissions = readFileSync("lib/system-health/runtime-privileges.mjs", "utf8");
  assert.match(permissions, /uss\.publish_email_copy\(uuid,text,integer,jsonb\)/);
  assert.match(permissions, /uss\.ensure_member_role\(uuid\)/);
  for (const file of readdirSync("lib/system-health/checks")) assert.doesNotMatch(readFileSync("lib/system-health/checks/" + file, "utf8"), /function validUrl|https:\/\/|fetch\(/, file);
});

test("shared runtime probe checks the real 027 and 028 grants on a non-owner role", async () => {
  const owner = await readRuntimePrivileges(query);
  assert.equal(owner.broadWrites, true);
  await query("CREATE ROLE health_runtime");
  const grants = readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', '"health_runtime"');
  await pg.exec(grants);
  await query("SET ROLE health_runtime");
  try {
    assert.deepEqual(await readRuntimePrivileges(query), { missing: 0, denied: 0, broadWrites: false });
  } finally {
    await query("RESET ROLE");
  }
  await query("REVOKE EXECUTE ON FUNCTION uss.ensure_member_role(uuid) FROM health_runtime");
  await query("SET ROLE health_runtime");
  try {
    assert.equal((await readRuntimePrivileges(query)).denied, 1);
  } finally {
    await query("RESET ROLE");
  }
});
