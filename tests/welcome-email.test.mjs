// 6.2 / T2: idempotent "Welcome to the crew" email. PGlite only; the provider is always a fake.
// Drives the authoritative transition (009 consume_email_verification) and the protected job (021/028).
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";

const require = createRequire(import.meta.url), ts = require("typescript"), pg = new PGlite({ extensions: { citext, pgcrypto } });
process.env.EVENT_PASS_TOKEN_KEYS = JSON.stringify({ job: randomBytes(32).toString("hex") });
process.env.EVENT_PASS_TOKEN_KEY_ID = "job";
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const sql = { query: (text, params = []) => ({ text, params }), transaction: (statements) => pg.transaction(async tx => { const out = []; for (const q of statements) out.push((await tx.query(q.text, q.params)).rows); return out; }) };
const modules = new Map();
function load(file) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file).exports;
  const m = { exports: {} };
  modules.set(file, m);
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const req = s => {
    if (s === "server-only") return {};
    if (s === "@/lib/db") return { query, getSql: () => sql };
    if (s === "./account-provisioning") return { getCurrentAccount: async () => null };
    if (s.startsWith("@/")) return load(resolve(s.slice(2) + ".ts"));
    if (s.startsWith(".")) return load(resolve(dirname(file), s + ".ts"));
    return require(s);
  };
  vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(req, m, m.exports);
  return m.exports;
}
const job = load("lib/notifications/notification-job.ts");

let mode = "ok";
const calls = [];
const fake = {
  name: "fake", idempotencyRetentionSeconds: 86400,
  send: async msg => {
    calls.push(msg);
    if (mode === "timeout") return { ok: false, code: "EMAIL_PROVIDER_TIMEOUT", retryable: true };
    if (mode === "transient") return { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: true };
    if (mode === "invalid") return { ok: false, code: "EMAIL_DELIVERY_FAILED", retryable: false };
    if (mode === "throw") throw Error("RAW PROVIDER SECRET");
    return { ok: true, messageId: "msg-" + randomUUID() };
  },
};
const delivery = { provider: fake, from: "USS Running <no-reply@example.test>", baseUrl: "https://uss.example.test" };
const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));
before(async () => { await migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, migrations); });
after(async () => pg.close());

const hash = () => createHash("sha256").update(randomBytes(32)).digest("hex");
async function pending(displayName = "Ardi Runner") {
  return (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,display_name) VALUES($1,$2,$3) RETURNING *", [randomUUID(), randomUUID() + "@example.test", displayName]))[0];
}
async function issue(account) {
  const token = hash();
  const [row] = await query("SELECT * FROM uss.issue_email_verification($1,$2,1800,1,3600,50)", [account.id, token]);
  assert.equal(row.code, "VERIFICATION_ISSUED");
  return token;
}
const consume = token => query("SELECT uss.consume_email_verification($1) AS code", [token]).then(rows => rows[0].code);
const welcomes = account => query("SELECT * FROM uss.notification_deliveries WHERE account_id=$1 AND notification_type='member_welcome' ORDER BY queued_at,id", [account.id]);
const due = () => query("UPDATE uss.notification_deliveries SET next_attempt_at=now()-interval '1 second' WHERE schema_version=1 AND status='failed' AND retryable");
const drain = async () => {
  await query("UPDATE uss.notification_deliveries SET cancelled_at=now(),last_error_code='TEST_DRAINED' WHERE schema_version=1 AND cancelled_at IS NULL AND status<>'sent'");
  calls.length = 0;
  mode = "ok";
};
const sentTo = account => calls.filter(message => message.to === account.email);

test("successful verification captures exactly one welcome intent in the same transaction", async () => {
  await drain();
  const account = await pending();
  assert.equal((await welcomes(account)).length, 0, "nothing before verification");
  assert.equal(await consume(await issue(account)), "VERIFICATION_SUCCESS");
  const [intent, ...rest] = await welcomes(account);
  assert.equal(rest.length, 0);
  assert.equal(intent.idempotency_key, "app/member/" + account.id + "/welcome");
  assert.equal(intent.recipient, account.email);
  assert.equal(intent.template_version, 2);
  assert.equal(intent.status, "queued");
  assert.equal(intent.registration_id, null);
  assert.equal(intent.event_id, null);
  assert.match(intent.payload.memberId, /^USS-\d{6,19}$/);
  assert.deepEqual(Object.keys(intent.payload).sort(), ["displayName", "memberId", "presentation"]);
  const accountRow = (await query("SELECT barcode_value FROM uss.accounts WHERE id=$1", [account.id]))[0];
  assert.ok(!JSON.stringify(intent.payload).includes(accountRow.barcode_value), "no member barcode in the intent");

  const report = await job.runNotificationJob(delivery);
  assert.equal(report.sent, 1);
  const [mail] = sentTo(account);
  assert.equal(mail.idempotencyKey, intent.idempotency_key);
  assert.equal(mail.subject, "Welcome to the crew, Ardi.");
  assert.match(mail.text, /Complete your USS ID: https:\/\/uss\.example\.test\/dashboard\/onboarding/);
  assert.ok(!mail.text.includes(accountRow.barcode_value) && !mail.html.includes(accountRow.barcode_value));
  assert.equal((await welcomes(account))[0].status, "sent");
});

test("031: the welcome greets by profile name, then account display name, then neutrally", async () => {
  await drain();
  const profiled = await pending("USS Member");
  await query("INSERT INTO uss.member_profiles(account_id,full_name) VALUES($1,$2)", [profiled.id, "  Sari Pelari  "]);
  const nameless = await pending("  Budi Lari  ");
  await query("INSERT INTO uss.member_profiles(account_id,full_name) VALUES($1,NULL)", [nameless.id]);
  const blank = await pending("   ");
  for (const account of [profiled, nameless, blank]) assert.equal(await consume(await issue(account)), "VERIFICATION_SUCCESS");
  const name = async account => (await welcomes(account))[0].payload.displayName;
  assert.equal(await name(profiled), "Sari Pelari", "profile name wins over the provider display name");
  assert.equal(await name(nameless), "Budi Lari", "trimmed display name when the profile has no name");
  assert.equal(await name(blank), null, "no usable name is saved as null");
  for (const account of [profiled, nameless, blank]) assert.deepEqual(Object.keys((await welcomes(account))[0].payload).sort(), ["displayName", "memberId", "presentation"]);
  await job.runNotificationJob(delivery);
  assert.equal(sentTo(profiled)[0].subject, "Welcome to the crew, Sari.");
  assert.equal(sentTo(nameless)[0].subject, "Welcome to the crew, Budi.");
  assert.equal(sentTo(blank)[0].subject, "Welcome to the crew.");
  assert.ok(!sentTo(profiled)[0].text.includes("USS Member"), "the provider name is not used when a profile name exists");
});

test("a failed verification transaction rolls back the welcome intent with the activation", async () => {
  await drain();
  const account = await pending();
  const token = await issue(account);
  await assert.rejects(pg.transaction(async tx => {
    await tx.query("SELECT uss.consume_email_verification($1)", [token]);
    throw new Error("abort after activation");
  }));
  assert.equal((await query("SELECT status FROM uss.accounts WHERE id=$1", [account.id]))[0].status, "pending_verification");
  assert.equal((await welcomes(account)).length, 0);
});

test("replayed verification token neither re-activates nor queues another welcome", async () => {
  await drain();
  const account = await pending();
  const token = await issue(account);
  assert.equal(await consume(token), "VERIFICATION_SUCCESS");
  await job.runNotificationJob(delivery);
  for (let i = 0; i < 3; i++) assert.equal(await consume(token), "VERIFICATION_ALREADY_USED");
  assert.equal((await welcomes(account)).length, 1);
  assert.equal((await job.runNotificationJob(delivery)).sent, 0);
  assert.equal(sentTo(account).length, 1);
});

test("concurrent activations converge on one intent (row lock + unique idempotency key)", async () => {
  await drain();
  const account = await pending();
  const first = await issue(account);
  const outcomes = await Promise.all([consume(first), consume(first), query("UPDATE uss.accounts SET status='active',email_verified_at=now() WHERE id=$1 AND status='pending_verification'", [account.id])]);
  assert.deepEqual(outcomes.slice(0, 2).sort(), ["VERIFICATION_ALREADY_USED", "VERIFICATION_SUCCESS"]);
  assert.equal((await welcomes(account)).length, 1);
  // The database itself refuses a second logical welcome for the same account.
  await assert.rejects(query(
    "INSERT INTO uss.notification_deliveries(notification_type,account_id,recipient,idempotency_key,schema_version,template_key,template_version,payload) VALUES('member_welcome',$1,$2,$3,1,'member_welcome',2,'{}')",
    [account.id, account.email, "app/member/" + account.id + "/welcome"]), /duplicate key|unique/i);
  await Promise.all([job.runNotificationJob(delivery), job.runNotificationJob(delivery), job.runNotificationJob(delivery)]);
  assert.equal(sentTo(account).length, 1);
});

test("duplicate and concurrent job runs send the welcome once", async () => {
  await drain();
  const accounts = [];
  for (let i = 0; i < 4; i++) { const account = await pending("Runner " + i); await consume(await issue(account)); accounts.push(account); }
  await Promise.all([job.runNotificationJob(delivery), job.runNotificationJob(delivery)]);
  await job.runNotificationJob(delivery);
  for (const account of accounts) {
    assert.equal(sentTo(account).length, 1);
    const [intent] = await welcomes(account);
    assert.equal(intent.attempt_count, 1);
    assert.equal(intent.status, "sent");
  }
});

test("provider timeout is retried later with the identical envelope and idempotency key", async () => {
  await drain();
  const account = await pending();
  await consume(await issue(account));
  mode = "timeout";
  const first = await job.runNotificationJob(delivery);
  assert.equal(first.retryScheduled, 1);
  let [intent] = await welcomes(account);
  assert.equal(intent.status, "failed");
  assert.equal(intent.retryable, true);
  assert.equal(intent.last_error_code, "EMAIL_PROVIDER_TIMEOUT");
  assert.equal((await job.runNotificationJob(delivery)).claimed, 0, "not before next_attempt_at");
  mode = "ok";
  await due();
  await job.runNotificationJob(delivery);
  [intent] = await welcomes(account);
  assert.equal(intent.status, "sent");
  const attempts = sentTo(account);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[1], attempts[0], "retry replays the first envelope exactly");
});

test("transient failures back off, then become terminal and visible without further sends", async () => {
  await drain();
  const account = await pending();
  await consume(await issue(account));
  mode = "transient";
  await job.runNotificationJob(delivery);
  let [intent] = await welcomes(account);
  const gap = (new Date(intent.next_attempt_at) - new Date(intent.failed_at)) / 1000;
  assert.ok(gap >= 59 && gap <= 61, String(gap));
  await due(); await job.runNotificationJob(delivery);
  await due(); await job.runNotificationJob(delivery);
  [intent] = await welcomes(account);
  assert.equal(intent.attempt_count, 3);
  assert.equal(intent.status, "failed");
  assert.equal(intent.retryable, false);
  await query("UPDATE uss.notification_deliveries SET next_attempt_at=now() WHERE id=$1", [intent.id]);
  const before = sentTo(account).length;
  await job.runNotificationJob(delivery);
  assert.equal(sentTo(account).length, before, "terminal stays terminal");
  const failedMetric = (await query("SELECT count(*)::int n FROM uss.notification_deliveries WHERE id=$1 AND status IN ('failed','bounced') AND cancelled_at IS NULL", [intent.id]))[0].n;
  assert.equal(failedMetric, 1, "counted by the admin failed-notifications metric");
});

test("invalid recipient / permanent provider rejection fails once, sanitized, never retried", async () => {
  await drain();
  const account = await pending();
  await consume(await issue(account));
  mode = "invalid";
  await job.runNotificationJob(delivery);
  let [intent] = await welcomes(account);
  assert.equal(intent.status, "failed");
  assert.equal(intent.retryable, false);
  mode = "ok";
  await due();
  await job.runNotificationJob(delivery);
  assert.equal(sentTo(account).length, 1);
  const thrower = await pending();
  await consume(await issue(thrower));
  mode = "throw";
  await job.runNotificationJob(delivery);
  [intent] = await welcomes(thrower);
  assert.equal(intent.last_error_code, "EMAIL_DELIVERY_FAILED");
  assert.ok(!JSON.stringify(intent).includes("RAW PROVIDER SECRET"));
});

test("already-active accounts never get a welcome (direct insert, token for active account, reactivation)", async () => {
  await drain();
  const active = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING *", [randomUUID(), randomUUID() + "@example.test"]))[0];
  assert.equal((await welcomes(active)).length, 0);
  const account = await pending();
  await consume(await issue(account));
  await job.runNotificationJob(delivery);
  // Suspension and reactivation is not the pending_verification -> active transition.
  await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1", [account.id]);
  await query("UPDATE uss.accounts SET status='active' WHERE id=$1", [account.id]);
  await query("UPDATE uss.accounts SET display_name='Renamed' WHERE id=$1", [account.id]);
  assert.equal((await welcomes(account)).length, 1);
  assert.equal((await job.runNotificationJob(delivery)).sent, 0);
});

test("suspended, deactivated or re-addressed accounts never receive a queued welcome", async () => {
  await drain();
  const suspended = await pending(), deactivated = await pending(), moved = await pending();
  for (const account of [suspended, deactivated, moved]) await consume(await issue(account));
  await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1", [suspended.id]);
  await query("UPDATE uss.accounts SET status='deactivated' WHERE id=$1", [deactivated.id]);
  await query("UPDATE uss.accounts SET email=$2 WHERE id=$1", [moved.id, randomUUID() + "@example.test"]);
  await job.runNotificationJob(delivery);
  assert.equal(calls.length, 0);
  for (const account of [suspended, deactivated, moved]) {
    const [intent] = await welcomes(account);
    assert.ok(intent.cancelled_at);
    assert.equal(intent.last_error_code, "NOTIFICATION_SUPERSEDED");
  }
  // A suspended account cannot complete verification, so no intent is ever captured.
  const blocked = await pending();
  const token = await issue(blocked);
  await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1", [blocked.id]);
  assert.equal(await consume(token), "ACCOUNT_SUSPENDED");
  assert.equal((await welcomes(blocked)).length, 0);
});

test("staff resend/cancel cannot target welcome intents; one logical welcome per account overall", async () => {
  await drain();
  const account = await pending();
  await consume(await issue(account));
  const [intent] = await welcomes(account);
  const [admin] = await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING id", [randomUUID(), randomUUID() + "@example.test"]);
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='super_admin'", [admin.id]);
  const [claim] = await query("SELECT * FROM uss.claim_application_notification($1,$2,$3,'fake',$4)", [admin.id, intent.id, "a".repeat(64), intent.version]);
  assert.equal(claim.code, "NOTIFICATION_NOT_FOUND");
  const duplicates = await query("SELECT account_id,count(*)::int n FROM uss.notification_deliveries WHERE notification_type='member_welcome' GROUP BY account_id HAVING count(*)>1");
  assert.deepEqual(duplicates, []);
  assert.match(readFileSync("database/migrations/028_email_settings_and_welcome.sql", "utf8"), /WHEN \(OLD\.status = 'pending_verification' AND NEW\.status = 'active'/);
});

test("welcome failures are visible in the staff queue but only the protected job may retry them", async () => {
  await drain();
  const account = await pending();
  await consume(await issue(account));
  mode = "invalid";
  await job.runNotificationJob(delivery);
  mode = "ok";
  const [admin] = await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING id", [randomUUID(), randomUUID() + "@example.test"]);
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='admin'", [admin.id]);
  const repo = load("lib/notifications/notification-repository.ts");
  const items = await repo.listNotifications(admin.id, { type: "member_welcome", status: "failed", cursor: null, limit: 50 });
  const row = items.find(item => item.account_id === account.id);
  assert.ok(row, "failed welcome is listed for triage");
  const { loader } = await import("./frontend-loader.mjs");
  const model = loader()("features/notifications-cms/model.ts");
  const dto = { type: "member_welcome", status: "failed", retryable: true };
  assert.equal(model.canResend(dto), false);
  assert.equal(model.canCancel(dto), false);
  assert.ok(model.NOTIFICATION_TYPES.includes("member_welcome"));
});
