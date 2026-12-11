import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loader } from "./frontend-loader.mjs";
import { addApprovedPhoto } from "./member-identity-fixtures.mjs";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";
import { assertCitextInPublic, bootstrapSuperAdmin, BootstrapPreflightError } from "../scripts/admin/bootstrap.mjs";

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const transaction = statements => pg.transaction(async db => {
  const results = [];
  for (const { text, params } of statements) results.push((await db.query(text, params)).rows);
  return results;
});
const adapter = { query, transaction };
const sql = { query: (text, params = []) => ({ text, params }), transaction };
let current = null;
const load = loader({
  sharp: { default: sharp },
  "@/lib/db": { query, getSql: () => sql },
  "./account-provisioning": { getCurrentAccount: async () => current },
});
const { createMemberIdentityService, identityResult, normalizeAvatar, reviewMemberAvatar } = load("lib/member/identity-service.ts");
const { MemoryStorage } = load("lib/media/storage/memory-provider.ts");
const { getOwnMemberProfile, updateOwnMemberProfile } = load("lib/member/profile-actions.ts");
const { getOwnMemberCardPresentation } = load("lib/member/member-card-actions.ts");
const { registerCurrentAccountForEvent } = load("lib/registrations/registration-actions.ts");
const { getCurrentEventPass } = load("lib/passes/pass-actions.ts");
const { readAsset } = load("lib/media/media-repository.ts");
const storage = new MemoryStorage();
const delivery = [];
storage.deliveryUrl = async (key, visibility) => {
  delivery.push([key, visibility]);
  return "https://private-storage.example.test/temporary-photo?signed=synthetic";
};
const identity = createMemberIdentityService(storage);
const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));

function actAs(account) {
  current = account ? { id: account.id, status: account.status, emailVerifiedAt: account.email_verified_at } : null;
}

async function fixture(role = "member", status = "active", privacy = true) {
  const [account] = await query(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at)
    VALUES($1,$2,$3,CASE WHEN $3='active' THEN now() END) RETURNING *`, [randomUUID(), `${randomUUID()}@fixture.invalid`, status]);
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [account.id, role]);
  await query(`INSERT INTO uss.member_profiles(account_id,full_name,phone,emergency_contact_name,emergency_contact_phone,privacy_consent_at)
    VALUES($1,'Synthetic Runner','+12025550100','Synthetic Contact','+12025550101',CASE WHEN $2 THEN now() END)`, [account.id, privacy]);
  return account;
}

async function fixtureImage() {
  return await sharp({ create: { width: 720, height: 640, channels: 3, background: "#123456" } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
}

async function payload(bytes, mime = "image/jpeg", version) {
  const result = await getOwnMemberProfile();
  assert.equal(result.ok, true);
  const form = new FormData();
  form.set("version", version ?? result.data.profile.version);
  form.set("photo", new File([bytes], "camera.jpg", { type: mime }));
  return form;
}

const avatarRecord = async id => (await query(`SELECT p.avatar_status,p.avatar_rejection_reason,m.*
  FROM uss.member_profiles p LEFT JOIN uss.media_assets m ON m.id=p.avatar_media_id WHERE p.account_id=$1`, [id]))[0];

before(async () => {
  await migrate(adapter, migrations.filter(item => item.version < "020"));
});
after(() => pg.close());

test("020 backfills old accounts and keeps their audit/concurrency and opaque identifiers", async () => {
  const legacy = await fixture();
  await migrate(adapter, migrations);
  const [row] = await query("SELECT *,uss.format_member_number(member_number) formatted FROM uss.accounts WHERE id=$1", [legacy.id]);
  assert.match(row.formatted, /^USS-\d{6,}$/);
  for (const key of ["id", "member_id", "barcode_value", "version", "email"]) assert.equal(row[key], legacy[key]);
  assert.equal(Date.parse(row.updated_at), Date.parse(legacy.updated_at));
  const newer = await fixture();
  assert.notEqual(row.member_number, newer.member_number);
  await assert.rejects(query("UPDATE uss.accounts SET member_number=member_number+100 WHERE id=$1", [legacy.id]), { code: "23514" });
  assert.equal((await query("SELECT uss.format_member_number(1234567) AS formatted"))[0].formatted, "USS-1234567");
});

test("bootstrap checks lifecycle, permits a single concurrent winner and is idempotent", async () => {
  assert.equal(await bootstrapSuperAdmin(query, "missing@fixture.invalid"), "ROLE_TARGET_NOT_FOUND");
  assert.equal(await bootstrapSuperAdmin(query, (await fixture("member", "pending_verification")).email), "ROLE_TARGET_INELIGIBLE");
  const a = await fixture(), b = await fixture();
  const result = await Promise.all([bootstrapSuperAdmin(query, a.email.toUpperCase()), bootstrapSuperAdmin(query, b.email)]);
  assert.deepEqual([...result].sort(), ["OK", "ROLE_BOOTSTRAP_CLOSED"]);
  const winner = result[0] === "OK" ? a : b;
  assert.equal(await bootstrapSuperAdmin(query, winner.email), "ALREADY_BOOTSTRAPPED");
  assert.equal((await query("SELECT count(*)::int total FROM uss.audit_logs WHERE action='role.bootstrap'"))[0].total, 1);
  await pg.exec("CREATE ROLE bootstrap_runtime_test NOLOGIN");
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', '"bootstrap_runtime_test"'));
  await pg.exec("SET ROLE bootstrap_runtime_test");
  try {
    await assert.rejects(bootstrapSuperAdmin(query, winner.email), { code: "42501" });
    await query("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES($1,$2)", [randomUUID(), "runtime@fixture.invalid"]);
  } finally {
    await pg.exec("RESET ROLE");
  }
});

test("upload decodes, normalizes, strips metadata, writes privately and cannot be reused through CMS", async () => {
  const member = await fixture();
  actAs(member);
  const bytes = await fixtureImage();
  const request = await payload(bytes);
  const result = await identityResult(() => identity.uploadOwnAvatar(request));
  assert.equal(result.ok, true, JSON.stringify(result));
  const row = await avatarRecord(member.id);
  assert.equal(row.purpose, "member_avatar");
  assert.equal(row.avatar_status, "approved");
  assert.equal(row.public_url, null);
  assert.equal(row.visibility, "private");
  assert.deepEqual(delivery.at(-1), [row.storage_key, "private"]);
  const actual = await sharp(storage.readForTest(row.storage_key)).metadata();
  assert.equal(actual.format, "webp");
  assert.equal(actual.width, 512);
  assert.equal(actual.height, 512);
  assert.equal(actual.exif, undefined);
  assert.equal(actual.xmp, undefined);
  assert.equal((await getOwnMemberCardPresentation()).ok, true);
  assert.equal((await readAsset(row.id, (await fixture("admin")).id)).data, null);
  assert.equal((await readAsset(row.id)).data, null);
  assert.equal((await identityResult(() => identity.uploadOwnAvatar(request))).code, "AVATAR_CONFLICT");
  const audit = await query("SELECT action FROM uss.audit_logs WHERE entity_id=$1 AND action LIKE 'member.avatar.%'", [member.id]);
  assert.deepEqual(audit.map(item => item.action).sort(), ["member.avatar.requested", "member.avatar.uploaded"]);
});

test("invalid, misleading, oversized and undersized images do not pass normalization", async () => {
  const valid = await fixtureImage();
  const tiny = await sharp({ create: { width: 20, height: 20, channels: 3, background: "white" } }).jpeg().toBuffer();
  for (const [bytes, mime] of [[valid, "image/png"], [valid, "image/svg+xml"], [tiny, "image/jpeg"],
    [new Uint8Array(900_001), "image/jpeg"], [new Uint8Array([255, 216, 255]), "image/jpeg"]]) {
    await assert.rejects(normalizeAvatar(new File([bytes], "photo", { type: mime })), { code: "AVATAR_INVALID" });
  }
});

test("server-side storage failures release their quota reservation; user-side failures still count", async () => {
  const member = await fixture();
  actAs(member);
  const unavailable = createMemberIdentityService({ ...storage, put: async () => { throw Error("storage failure"); } });
  const valid = await payload(await fixtureImage());
  // More storage failures than the hourly quota allows: none of them may lock the member out.
  for (let i = 0; i < 7; i++) assert.equal((await identityResult(() => unavailable.uploadOwnAvatar(valid))).code, "AVATAR_UNAVAILABLE");
  const audit = await query(`SELECT id,action,change_summary FROM uss.audit_logs
    WHERE actor_account_id=$1 AND action LIKE 'member.avatar.%' ORDER BY created_at,action`, [member.id]);
  const requested = audit.filter(row => row.action === "member.avatar.requested");
  const released = audit.filter(row => row.action === "member.avatar.request_released");
  assert.equal(requested.length, 7);
  assert.equal(released.length, 7);
  assert.deepEqual(released.map(row => row.change_summary.requestId).sort(), requested.map(row => row.id).sort());
  assert.ok(released.every(row => row.change_summary.reason === "storage_unavailable"));
  assert.equal((await avatarRecord(member.id)).id, null);
  assert.equal((await getOwnMemberCardPresentation()).code, "PROFILE_INCOMPLETE");
  // User-side failures keep consuming the bounded quota.
  const invalid = await payload(new Uint8Array([1, 2, 3]));
  for (let i = 0; i < 6; i++) assert.equal((await identityResult(() => identity.uploadOwnAvatar(invalid))).code, "AVATAR_INVALID");
  const limited = await identityResult(() => identity.uploadOwnAvatar(valid));
  assert.equal(limited.code, "IDENTITY_RATE_LIMITED");
  assert.equal(limited.retryAfterSeconds, 3600);
  assert.equal((await avatarRecord(member.id)).id, null);
});

test("attempts that reached storage keep counting toward the quota", async () => {
  const member = await fixture();
  actAs(member);
  const image = await fixtureImage();
  for (let i = 0; i < 6; i++) {
    const upload = await payload(image);
    assert.equal((await identityResult(() => identity.uploadOwnAvatar(upload))).ok, true);
  }
  const seventh = await payload(image);
  assert.equal((await identityResult(() => identity.uploadOwnAvatar(seventh))).code, "IDENTITY_RATE_LIMITED");
  const [{ n }] = await query(`SELECT count(*)::int AS n FROM uss.audit_logs
    WHERE actor_account_id=$1 AND action='member.avatar.request_released'`, [member.id]);
  assert.equal(n, 0);
});

test("a quota release is idempotent and only applies to the actor's own reservation", async () => {
  const { releaseAvatarReservation } = load("lib/member/identity-repository.ts");
  const owner = await fixture(), other = await fixture();
  const [{ id: requestId }] = await query(`INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id)
    VALUES($1,'member.avatar.requested','member_profile',$1) RETURNING id`, [owner.id]);
  assert.equal(await releaseAvatarReservation(other.id, requestId, "storage_unavailable"), false);
  assert.equal(await releaseAvatarReservation(owner.id, randomUUID(), "storage_unavailable"), false);
  assert.equal(await releaseAvatarReservation(owner.id, requestId, "storage_unavailable"), true);
  assert.equal(await releaseAvatarReservation(owner.id, requestId, "storage_unavailable"), false);
  const [{ n }] = await query(`SELECT count(*)::int AS n FROM uss.audit_logs
    WHERE action='member.avatar.request_released' AND change_summary->>'requestId'=$1`, [requestId]);
  assert.equal(n, 1);
});

test("staff moderation requires a reason, protects stale replacements and disables member entry points", async () => {
  const member = await fixture(), staff = await fixture("admin");
  actAs(member);
  const image = await fixtureImage();
  const upload = async () => {
    const photo = await payload(image);
    assert.equal((await identityResult(() => identity.uploadOwnAvatar(photo))).ok, true);
    return (await avatarRecord(member.id)).id;
  };
  const previous = await upload(), avatarId = await upload();
  const reject = { accountId: member.id, avatarId, decision: "rejected", reason: "Use a well-lit photo." };
  assert.equal((await identityResult(() => reviewMemberAvatar(reject))).code, "INSUFFICIENT_PERMISSION");
  actAs(staff);
  assert.equal((await identityResult(() => reviewMemberAvatar({ ...reject, reason: " " }))).code, "PHOTO_REVIEW_INVALID");
  assert.equal((await identityResult(() => reviewMemberAvatar({ ...reject, avatarId: previous }))).code, "AVATAR_CONFLICT");
  assert.equal((await identityResult(() => reviewMemberAvatar(reject))).ok, true);
  assert.equal((await avatarRecord(member.id)).avatar_rejection_reason, reject.reason);
  const [event] = await query("INSERT INTO uss.events(slug,title,starts_at) VALUES($1,'Synthetic Event',now()) RETURNING id", [randomUUID()]);
  const [registration] = await query("INSERT INTO uss.event_registrations(event_id,account_id) VALUES($1,$2) RETURNING id", [event.id, member.id]);
  actAs(member);
  assert.equal((await getOwnMemberCardPresentation()).code, "PROFILE_INCOMPLETE");
  assert.equal((await registerCurrentAccountForEvent({ eventId: event.id })).code, "PROFILE_INCOMPLETE");
  assert.equal((await getCurrentEventPass({ eventId: event.id, registrationId: registration.id })).code, "PROFILE_INCOMPLETE");
  actAs(staff);
  assert.equal((await identityResult(() => reviewMemberAvatar({ accountId: member.id, avatarId, decision: "approved" }))).ok, true);
  actAs(member);
  assert.equal((await getOwnMemberCardPresentation()).ok, true);
  assert.equal((await avatarRecord(member.id)).avatar_rejection_reason, null);
});

test("photo review: same result is a no-op, a changed rejection reason is an audited correction, replacements conflict", async () => {
  const member = await fixture(), staff = await fixture("admin"), other = await fixture("admin");
  actAs(member);
  const image = await fixtureImage();
  { const form = await payload(image); assert.equal((await identityResult(() => identity.uploadOwnAvatar(form))).ok, true); }
  const avatarId = (await avatarRecord(member.id)).id;
  const reviews = async () => (await query(`SELECT action,change_summary FROM uss.audit_logs
    WHERE entity_id=$1 AND action LIKE 'member.avatar.review%' ORDER BY created_at,id`, [member.id]));
  const review = input => identityResult(() => reviewMemberAvatar({ accountId: member.id, avatarId, ...input }));
  actAs(staff);
  const first = await review({ decision: "rejected", reason: "Use a well-lit photo." });
  assert.equal(first.ok, true);
  assert.equal(first.data.outcome, "reviewed");
  assert.equal(first.data.status, "rejected");
  assert.equal(first.data.reason, "Use a well-lit photo.");
  assert.match(first.data.reviewedAt, /^\d{4}-\d{2}-\d{2}T/);
  const [{ avatar_reviewed_at: stamped }] = await query("SELECT avatar_reviewed_at FROM uss.member_profiles WHERE account_id=$1", [member.id]);
  // Identical status + reason: OK, no write, no audit, stored result returned.
  const same = await review({ decision: "rejected", reason: "  Use a well-lit photo. " });
  assert.equal(same.ok, true);
  assert.deepEqual([same.data.outcome, same.data.status, same.data.reason, same.data.reviewedAt],
    ["unchanged", "rejected", "Use a well-lit photo.", first.data.reviewedAt]);
  const [{ avatar_reviewed_at: after }] = await query("SELECT avatar_reviewed_at FROM uss.member_profiles WHERE account_id=$1", [member.id]);
  assert.equal(Date.parse(after), Date.parse(stamped));
  assert.equal((await reviews()).length, 1);
  // Another moderator re-rejects with a different reason: corrected and audited as a correction.
  actAs(other);
  const corrected = await review({ decision: "rejected", reason: "Face must be clearly visible." });
  assert.equal(corrected.ok, true);
  assert.deepEqual([corrected.data.outcome, corrected.data.status, corrected.data.reason],
    ["reason_corrected", "rejected", "Face must be clearly visible."]);
  assert.equal((await avatarRecord(member.id)).avatar_rejection_reason, "Face must be clearly visible.");
  const log = await reviews();
  assert.equal(log.length, 2);
  assert.equal(log[1].action, "member.avatar.review_reason_corrected");
  assert.equal(log[1].change_summary.previousReason, "Use a well-lit photo.");
  assert.equal(log[1].change_summary.reason, "Face must be clearly visible.");
  // Approval after rejection is a real review; approving again is unchanged.
  assert.equal((await review({ decision: "approved" })).data.outcome, "reviewed");
  const again = await review({ decision: "approved" });
  assert.deepEqual([again.data.outcome, again.data.status, again.data.reason], ["unchanged", "approved", null]);
  assert.equal((await reviews()).length, 3);
  // Member replaces the photo while two moderators hold the old card: both conflict, neither writes.
  actAs(member);
  { const form = await payload(image); assert.equal((await identityResult(() => identity.uploadOwnAvatar(form))).ok, true); }
  actAs(staff);
  const stale = await Promise.all([review({ decision: "rejected", reason: "Old photo reason." }), (actAs(other), review({ decision: "approved" }))]);
  assert.deepEqual(stale.map(result => result.code), ["AVATAR_CONFLICT", "AVATAR_CONFLICT"]);
  assert.equal((await reviews()).length, 3);
  assert.equal((await avatarRecord(member.id)).avatar_status, "approved");
  // Unauthorized and invalid requests are refused before any write.
  actAs(member);
  assert.equal((await review({ decision: "approved" })).code, "INSUFFICIENT_PERMISSION");
  actAs(staff);
  assert.equal((await review({ decision: "rejected", reason: "<b>x</b> bad" })).code, "PHOTO_REVIEW_INVALID");
  assert.equal((await reviews()).length, 3);
});

test("scanner authorizes staff, isolates DTO, and audits hits and misses without barcode values", async () => {
  const member = await fixture(), staff = await fixture("admin");
  actAs(member);
  const form = await payload(await fixtureImage());
  assert.equal((await identityResult(() => identity.uploadOwnAvatar(form))).ok, true);
  assert.equal((await identityResult(() => identity.lookupMember(member.barcode_value))).code, "INSUFFICIENT_PERMISSION");
  actAs(staff);
  const scan = value => identityResult(() => identity.lookupMember(value));
  const result = await scan(member.barcode_value);
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result.data).sort(), ["memberId", "name", "photo", "photoVerified", "status"]);
  assert.match(result.data.photo, /^https:\/\/private-storage\.example\.test\//);
  assert.equal((await scan(result.data.memberId)).code, "BARCODE_INVALID");
  assert.equal((await scan(`USS-${randomUUID().toUpperCase()}`)).code, "MEMBER_NOT_FOUND");
  for (let i = 0; i < 27; i++) await scan("invalid");
  assert.equal((await scan(member.barcode_value)).code, "IDENTITY_RATE_LIMITED");
  const audits = await query("SELECT change_summary FROM uss.audit_logs WHERE actor_account_id=$1", [staff.id]);
  assert.equal(audits.length, 30);
  assert.ok(audits.every(row => Object.keys(row.change_summary).join() === "outcome"));
  assert.ok(!JSON.stringify(audits).includes(member.barcode_value));
});

test("bootstrap refuses a new grant once any verified active super_admin exists", async () => {
  const existing = await fixture("super_admin"), candidate = await fixture();
  assert.ok(existing.id);
  const before = (await query("SELECT count(*)::int total FROM uss.audit_logs WHERE action='role.bootstrap'"))[0].total;
  assert.equal(await bootstrapSuperAdmin(query, candidate.email), "ROLE_BOOTSTRAP_CLOSED");
  assert.equal((await query(`SELECT count(*)::int total FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
    WHERE ar.account_id=$1 AND r.code='super_admin'`, [candidate.id]))[0].total, 0);
  assert.equal((await query("SELECT count(*)::int total FROM uss.audit_logs WHERE action='role.bootstrap'"))[0].total, before);
});

test("normalization strips EXIF and XMP GPS location data from camera photos", async () => {
  const gps = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="6,10.0S" exif:GPSLongitude="106,49.0E"/>' +
    "</rdf:RDF></x:xmpmeta>";
  const bytes = await sharp({ create: { width: 800, height: 900, channels: 3, background: "#345678" } })
    .withExif({ IFD0: { Make: "SyntheticPhone", Model: "GPS Fixture" }, IFD3: { GPSLatitudeRef: "S", GPSLongitudeRef: "E" } })
    .withXmp(gps).jpeg().toBuffer();
  const input = await sharp(bytes).metadata();
  assert.ok(input.exif?.length, "fixture must carry EXIF");
  assert.ok(input.xmp?.toString().includes("GPSLatitude"), "fixture must carry XMP GPS");
  const output = await normalizeAvatar(new File([bytes], "camera.jpg", { type: "image/jpeg" }));
  const meta = await sharp(output).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);
  assert.equal(meta.xmp, undefined);
  const raw = Buffer.from(output).toString("latin1");
  for (const marker of ["GPS", "SyntheticPhone", "Exif", "xmpmeta"]) assert.ok(!raw.includes(marker), marker);
});

test("downloadable card data carries no email, phone or emergency contact", async () => {
  const member = await fixture();
  actAs(member);
  const photo = await payload(await fixtureImage());
  assert.equal((await identityResult(() => identity.uploadOwnAvatar(photo))).ok, true);
  const card = await getOwnMemberCardPresentation();
  assert.equal(card.ok, true);
  assert.deepEqual(Object.keys(card.data).sort(), ["avatar", "barcode", "displayName", "memberId", "photo", "status"]);
  assert.match(card.data.memberId, /^USS-\d{6,}$/);
  const serialized = JSON.stringify(card);
  for (const secret of [member.email, "+12025550100", "+12025550101", "Synthetic Contact"]) assert.ok(!serialized.includes(secret), secret);
  const source = readFileSync("features/member-card/utils/download-card.ts", "utf8");
  const fields = new Set([...source.matchAll(/(?<![-\w])card\.(\w+)/g)].map(match => match[1]));
  assert.deepEqual([...fields].sort(), ["avatar", "barcode", "displayName", "memberId"]);
  assert.ok(!/email|phone|emergency/i.test(source));
});

test("bootstrap preflight requires citext in public and refuses other or missing namespaces", async () => {
  assert.equal(await assertCitextInPublic(query), "public");
  const isolated = new PGlite({ extensions: { citext } });
  const q = async (text, params = []) => (await isolated.query(text, params)).rows;
  try {
    await assert.rejects(assertCitextInPublic(q), error => error instanceof BootstrapPreflightError && /not installed/.test(error.message));
    await isolated.exec("CREATE SCHEMA extensions; CREATE EXTENSION citext SCHEMA extensions");
    await assert.rejects(assertCitextInPublic(q),
      error => error instanceof BootstrapPreflightError && /schema "extensions"/.test(error.message) && /requires it in "public"/.test(error.message));
    await isolated.exec("ALTER EXTENSION citext SET SCHEMA public");
    assert.equal(await assertCitextInPublic(q), "public");
  } finally {
    await isolated.close();
  }
  await assert.rejects(assertCitextInPublic(async () => []), BootstrapPreflightError);
  const script = readFileSync("scripts/admin/bootstrap.mjs", "utf8");
  const main = script.slice(script.indexOf("async function main"));
  assert.ok(main.indexOf("assertCitextInPublic(query)") > 0 && main.indexOf("assertCitextInPublic(query)") < main.indexOf("bootstrapSuperAdmin(query"),
    "admin:bootstrap runs the citext preflight before any bootstrap call");
  assert.match(main, /instanceof BootstrapPreflightError\) throw error/);
});

test("member photo URLs are capped at 300s regardless of the configured private TTL; CMS keeps its TTL", async () => {
  const { NeonS3Storage } = load("lib/media/storage/neon-s3-provider.ts");
  const { signedAvatar, AVATAR_URL_MAX_SECONDS } = load("lib/member/avatar-storage.ts");
  assert.equal(AVATAR_URL_MAX_SECONDS, 300);
  const s3 = new NeonS3Storage({ endpoint: "https://storage.example.invalid/", region: "us-east-1", accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "example-secret-not-real", publicBucket: "uss-public", privateBucket: "uss-private", privateUrlTtlSeconds: 900 });
  const cms = new URL(await s3.deliveryUrl("uss-media/cms.webp", "private"));
  assert.equal(cms.searchParams.get("X-Amz-Expires"), "900");
  const record = { id: randomUUID(), storageKey: `member-avatars/${randomUUID()}.webp`, provider: "neon-s3", width: 512, height: 512 };
  const avatar = new URL((await signedAvatar(record, s3)).url);
  assert.equal(avatar.searchParams.get("X-Amz-Expires"), "300");
  const short = new NeonS3Storage({ endpoint: "https://storage.example.invalid/", region: "us-east-1", accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "example-secret-not-real", publicBucket: "uss-public", privateBucket: "uss-private", privateUrlTtlSeconds: 120 });
  assert.equal(new URL((await signedAvatar(record, short)).url).searchParams.get("X-Amz-Expires"), "120");
  // A provider that ignores the cap (or returns a malformed expiry) never yields a usable identity URL.
  const fake = expires => ({ id: "fake", put: async () => {}, deliveryUrl: async () => `https://private.example.test/x.webp?X-Amz-Expires=${expires}` });
  const fakeRecord = { ...record, provider: "fake" };
  assert.equal(await signedAvatar(fakeRecord, fake("900")), null);
  assert.equal(await signedAvatar(fakeRecord, fake("abc")), null);
  assert.ok(await signedAvatar(fakeRecord, fake("300")));
  assert.equal(await signedAvatar({ ...record, storageKey: "uss-media/not-an-avatar.webp" }, s3), null);
});

test("AUDIT-01 (030): a sign-up that bypassed /join gets no card, RSVP, pass, job pass or photo processing until privacy is acknowledged", async () => {
  // Shape of an account provisioned from a direct Neon Auth sign-up: active, verified, member role, full contact
  // details and an approved photo, but recordSignupPrivacy never ran (privacy_consent_at IS NULL).
  const member = await fixture("member", "active", false);
  await addApprovedPhoto(query, member.id);
  assert.deepEqual((await query("SELECT uss.member_profile_missing($1) missing", [member.id]))[0].missing, ["privacyConsent"]);
  assert.equal((await query("SELECT uss.member_privacy_acknowledged($1) ok", [member.id]))[0].ok, false);
  const [event] = await query(`INSERT INTO uss.events(slug,title,starts_at,ends_at,status,registration_opens_at,registration_closes_at,capacity)
    VALUES($1,'Consent Run',now()+interval '2 days',now()+interval '3 days','registration_open',now()-interval '1 day',now()+interval '1 day',10) RETURNING id`, [randomUUID()]);
  const [registration] = await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING id", [event.id, member.id]);
  actAs(member);
  const profile = await getOwnMemberProfile();
  assert.equal(profile.ok, true);
  assert.deepEqual(profile.data.completion.missingFields, ["privacyConsent"]);
  assert.equal(profile.data.completion.percentage, 80);
  assert.equal((await getOwnMemberCardPresentation()).code, "PROFILE_INCOMPLETE");
  const [other] = await query(`INSERT INTO uss.events(slug,title,starts_at,ends_at,status,capacity) VALUES($1,'Second Run',now()+interval '2 days',now()+interval '3 days','registration_open',10) RETURNING id`, [randomUUID()]);
  assert.equal((await registerCurrentAccountForEvent({ eventId: other.id })).code, "PROFILE_INCOMPLETE");
  assert.equal((await getCurrentEventPass({ eventId: event.id, registrationId: registration.id })).code, "PROFILE_INCOMPLETE");
  const [job] = await query("SELECT * FROM uss.issue_event_pass_for_job($1,$2,$3,'k1')", [registration.id, randomUUID(), "a".repeat(64)]);
  assert.equal(job.code, "PROFILE_INCOMPLETE");
  assert.equal((await query("SELECT count(*)::int n FROM uss.event_passes WHERE registration_id=$1", [registration.id]))[0].n, 0);
  const photo = await payload(await fixtureImage());
  assert.equal((await identityResult(() => identity.uploadOwnAvatar(photo))).code, "PRIVACY_CONSENT_REQUIRED");
  assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE actor_account_id=$1 AND action LIKE 'member.avatar.%'", [member.id]))[0].n, 0);
  // The existing audited owner path records the acknowledgment; the member is then complete.
  const saved = await updateOwnMemberProfile({ expectedVersion: profile.data.profile.version, changes: { privacyConsent: true } });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.deepEqual(saved.data.completion.missingFields, []);
  assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE actor_account_id=$1 AND action='member.privacy_consent.accepted'", [member.id]))[0].n, 1);
  assert.equal((await getOwnMemberCardPresentation()).ok, true);
  assert.equal((await registerCurrentAccountForEvent({ eventId: other.id })).ok, true);
});
