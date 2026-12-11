// 034: "Please upload a new photo" email (owner-approved 2026-12-11). PGlite only; the provider is always a fake.
// Drives the review transition on member_profiles (trigger) and the protected job claim.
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
const due = () => query("UPDATE uss.notification_deliveries SET next_attempt_at=now()-interval '1 second' WHERE schema_version=1 AND status='failed' AND retryable");
const drain = async () => {
  await query("UPDATE uss.notification_deliveries SET cancelled_at=now(),last_error_code='TEST_DRAINED' WHERE schema_version=1 AND cancelled_at IS NULL AND status<>'sent'");
  calls.length = 0;
  mode = "ok";
};
const sentTo = account => calls.filter(message => message.to === account.email);

async function member({ status = "active", name = "Ardi Runner" } = {}) {
  const [a] = await query(`INSERT INTO uss.accounts(auth_provider_user_id,email,display_name,status,email_verified_at)
    VALUES($1,$2,$3,$4,CASE WHEN $4='pending_verification' THEN NULL ELSE now() END) RETURNING *`, [randomUUID(), randomUUID() + "@example.test", name, status]);
  await query("INSERT INTO uss.member_profiles(account_id,full_name) VALUES($1,$2)", [a.id, name]);
  return a;
}
async function upload(account) {
  const [m] = await query(`INSERT INTO uss.media_assets(storage_key,storage_provider,mime_type,byte_size,width,height,checksum_sha256,visibility,purpose,uploaded_by)
    VALUES($1,'blob','image/webp',2048,512,512,$2,'private','member_avatar',$3) RETURNING id`, ["member-avatars/" + randomUUID() + ".webp", hash(), account.id]);
  // Same columns as identity-repository attachAvatar: automatic approval, review fields cleared.
  await query(`UPDATE uss.member_profiles SET avatar_media_id=$2,avatar_status='approved',avatar_reviewed_at=NULL,avatar_reviewed_by=NULL,avatar_rejection_reason=NULL WHERE account_id=$1`, [account.id, m.id]);
  return m.id;
}
// Same columns as identity-repository reviewAvatar.
// 020 requires a reviewer and a 5-240 character reason for every rejection.
let reviewer;
const review = async (account, status, reason = null) => {
  reviewer ??= await member({ name: "Photo Reviewer" });
  return query(`UPDATE uss.member_profiles SET avatar_status=$2,avatar_reviewed_by=$4,avatar_reviewed_at=clock_timestamp(),avatar_rejection_reason=$3 WHERE account_id=$1`, [account.id, status, reason, reviewer.id]);
};
const intents = account => query("SELECT * FROM uss.notification_deliveries WHERE account_id=$1 AND notification_type='member_photo_rejected' ORDER BY queued_at,id", [account.id]);

test("rejecting a photo queues exactly one intent in the same transaction; reason corrections queue nothing", async () => {
  await drain();
  const account = await member();
  const asset = await upload(account);
  assert.equal((await intents(account)).length, 0, "upload (automatic approval) queues nothing");
  await review(account, "approved");
  assert.equal((await intents(account)).length, 0, "approval queues nothing");
  await review(account, "rejected", "Face not visible");
  const [intent, ...rest] = await intents(account);
  assert.equal(rest.length, 0);
  assert.equal(intent.idempotency_key, `app/member/${account.id}/photo-rejected/${asset}`);
  assert.equal(intent.template_version, 2); assert.equal(intent.status, "queued");
  assert.equal(intent.registration_id, null); assert.equal(intent.event_id, null); assert.equal(intent.recipient, account.email);
  assert.deepEqual(Object.keys(intent.payload).sort(), ["assetId", "displayName", "presentation", "reason"]);
  assert.equal(intent.payload.reason, "Face not visible"); assert.equal(intent.payload.assetId, asset);
  await review(account, "rejected", "Face not visible, and the photo is blurred");
  assert.equal((await intents(account)).length, 1, "a reason correction sends nothing new");
  // A failed review transaction rolls the intent back with it.
  const other = await member(); await upload(other);
  await assert.rejects(pg.transaction(async tx => {
    await tx.query("UPDATE uss.member_profiles SET avatar_status='rejected',avatar_reviewed_by=account_id,avatar_reviewed_at=now(),avatar_rejection_reason='Face hidden' WHERE account_id=$1", [other.id]);
    throw new Error("rollback");
  }));
  assert.equal((await intents(other)).length, 0);
});

test("a new photo that is rejected again gets its own email; the job sends each once", async () => {
  await drain();
  const account = await member();
  await upload(account); await review(account, "rejected", "Blurred");
  assert.equal((await job.runNotificationJob(delivery)).sent, 1);
  const second = await upload(account); await review(account, "rejected", "Still blurred");
  const rows = await intents(account);
  assert.equal(rows.length, 2); assert.equal(rows[1].payload.assetId, second); assert.equal(rows[1].payload.reason, "Still blurred");
  await job.runNotificationJob(delivery); await job.runNotificationJob(delivery);
  assert.equal(sentTo(account).length, 2, "one email per rejected photo, duplicate job runs send nothing more");
});

test("the email: approved draft text, reason, upload link, escaped; never the asset id or barcode", async () => {
  await drain();
  const account = await member({ name: "Sari <b>Lari</b> Pagi" });
  const asset = await upload(account); await review(account, "rejected", "Sunglasses & hat <hide> the face");
  assert.equal((await job.runNotificationJob(delivery)).sent, 1);
  const [mail] = sentTo(account);
  assert.equal(mail.subject, "Please upload a new photo");
  assert.match(mail.text, /we couldn.t use your USS Running profile photo: Sunglasses & hat <hide> the face\./);
  assert.match(mail.text, /Please upload a clear, recent photo of your face in My USS → Profile\. Until then your Member Card and new run registrations are paused\./);
  assert.match(mail.text, /https:\/\/uss\.example\.test\/dashboard\/onboarding/);
  assert.ok(mail.html.includes("Sunglasses &amp; hat &lt;hide&gt; the face"), "reason is escaped in HTML");
  assert.ok(!mail.html.includes("<b>Lari</b>") && !mail.html.includes("<hide>"));
  const barcode = (await query("SELECT barcode_value FROM uss.accounts WHERE id=$1", [account.id]))[0].barcode_value;
  for (const part of [mail.text, mail.html, mail.subject]) { assert.ok(!part.includes(asset)); assert.ok(!part.includes(barcode)); }
});

test("superseded at send time: new photo uploaded, photo approved later, or account not active -> nothing sent", async () => {
  await drain();
  const replaced = await member(); await upload(replaced); await review(replaced, "rejected", "Face hidden"); await upload(replaced);
  const approved = await member(); await upload(approved); await review(approved, "rejected", "Face hidden"); await review(approved, "approved");
  const suspended = await member(); await upload(suspended); await review(suspended, "rejected", "Face hidden");
  await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1", [suspended.id]);
  const deactivated = await member(); await upload(deactivated); await review(deactivated, "rejected", "Face hidden");
  await query("UPDATE uss.accounts SET status='deactivated' WHERE id=$1", [deactivated.id]);
  const report = await job.runNotificationJob(delivery);
  assert.equal(report.sent, 0);
  for (const a of [replaced, approved, suspended, deactivated]) {
    assert.equal(sentTo(a).length, 0);
    const [row] = await intents(a);
    assert.ok(row.cancelled_at, "superseded intents are cancelled, not retried");
    assert.equal(row.last_error_code, "NOTIFICATION_SUPERSEDED");
  }
});

test("staff resend/cancel cannot target photo emails (account-scoped, protected job only)", async () => {
  await drain();
  const account = await member(); await upload(account); await review(account, "rejected", "Face hidden");
  const [row] = await intents(account);
  const [claim] = await query("SELECT * FROM uss.claim_application_notification($1,$2,$3,'fake',$4)", [account.id, row.id, hash(), row.version]);
  assert.equal(claim.code, "NOTIFICATION_NOT_FOUND");
});
