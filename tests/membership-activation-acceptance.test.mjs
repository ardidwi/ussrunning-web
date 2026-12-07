// System audit 2026-12, owner priority: reliable member registration, email verification, login and first
// Super Admin activation. One PGlite database with every migration (001-030); every application step runs as a
// NON-OWNER role holding exactly database/runtime-grants.sql. Real modules end to end: executeAuthFlow ->
// provisioning (uss.ensure_member_role) -> recordSignupPrivacy -> issue/consume_email_verification ->
// welcome capture (028) -> notification job. Only Neon Auth (in-memory) and the email provider are fakes.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loader } from "./frontend-loader.mjs";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";
import { assertCitextInPublic, bootstrapSuperAdmin } from "../scripts/admin/bootstrap.mjs";

Object.assign(process.env, {
  RESEND_API_KEY: "re_test_not_real", EMAIL_FROM_ADDRESS: "no-reply@example.test", APP_BASE_URL: "http://localhost:3170",
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: "1", EMAIL_VERIFICATION_RATE_WINDOW_SECONDS: "3600", EMAIL_VERIFICATION_MAX_REQUESTS: "3",
});
const RUNTIME = "uss_runtime_acceptance";
const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const sql = { query: (text, params = []) => ({ text, params }), transaction: statements => pg.transaction(async tx => {
  const out = []; for (const s of statements) out.push((await tx.query(s.text, s.params)).rows); return out;
}) };
/** Owner-only inspection or setup; the application itself always runs as the runtime role. */
async function owner(fn) { await pg.exec("RESET ROLE"); try { return await fn(); } finally { await pg.exec(`SET ROLE ${RUNTIME}`); } }

// In-memory Neon Auth: provider users and one browser session at a time.
const users = new Map();
let session = null, immediateSession = true;
const providerUser = u => ({ id: u.id, email: u.email, name: u.name, emailVerified: false });
const fakeAuth = {
  async getSession() { return { data: session ? { user: providerUser(session) } : null, error: null }; },
  signUp: { async email({ email, password, name }) {
    if (users.has(email)) return { data: null, error: { code: "USER_ALREADY_EXISTS", status: 422 } };
    const u = { id: "provider-" + randomUUID(), email, password, name }; users.set(email, u);
    if (immediateSession) session = u;
    return { data: { user: providerUser(u), token: immediateSession ? "t" : null }, error: null };
  } },
  signIn: { async email({ email, password }) {
    const u = users.get(email);
    if (!u || u.password !== password) return { data: null, error: { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 } };
    session = u; return { data: { user: providerUser(u) }, error: null };
  } },
  async signOut() { session = null; return { data: { success: true }, error: null }; },
};
const sent = [];
const fakeProvider = { name: "fake", idempotencyRetentionSeconds: 86400,
  async send(message) { sent.push(message); return { ok: true, messageId: "msg-" + randomUUID() }; } };

const load = loader({
  "@/lib/db": { query, getSql: () => sql },
  "./server": { getAuth: () => fakeAuth, isAuthConfigured: () => true },
  "@/lib/auth/server": { getAuth: () => fakeAuth, isAuthConfigured: () => true },
  react: { cache: fn => fn },
  "@/lib/email/providers/resend": { createResendProvider: () => fakeProvider },
  "next/cache": { revalidatePath() {}, updateTag() {} },
});
const flow = load("lib/auth/flow-service.ts");
const { getCutoverAccount, recordSignupPrivacy } = load("lib/auth/cutover-account.ts");
const { requestOwnEmailVerification } = load("lib/auth/verification-actions.ts");
const { verifyEmailProof, issueEmailVerification } = load("lib/auth/email-verification.ts");
const { enforceRateLimits } = load("lib/security/rate-limit.ts");
const { resolveClientKey } = load("lib/security/client-key.ts");
const { requireCompleteMember } = load("lib/member/complete-member.ts");
const { runNotificationJob } = load("lib/notifications/notification-job.ts");

/** Exactly the production dependency set of flow-service.ts, with the provider calls going to the fake. */
const deps = {
  configured: () => true,
  login: (email, password) => fakeAuth.signIn.email({ email, password }),
  signup: (email, password, name) => fakeAuth.signUp.email({ email, password, name }),
  account: getCutoverAccount, consent: recordSignupPrivacy, resend: requestOwnEmailVerification, verify: verifyEmailProof,
  autoVerify: account => issueEmailVerification(account.id, { onlyWithoutLiveLink: true }),
  forgot: async () => ({ data: { status: true } }), reset: async () => ({ data: { status: true } }),
  rateLimit: (operation, email) => enforceRateLimits(flow.authRateLimitChecks(operation, resolveClientKey(null), email)),
};
const form = fields => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const PASSWORD = "Correct-Horse-9-battery";
const register = (email, fullName = "Synthetic Runner") => flow.executeAuthFlow("register", form({ email, password: PASSWORD, confirmPassword: PASSWORD, fullName, consent: "true" }), undefined, deps);
const login = email => flow.executeAuthFlow("login", form({ email, password: PASSWORD }), "/dashboard", deps);
const resend = () => flow.executeAuthFlow("resend", form({}), undefined, deps);
const verify = token => flow.executeAuthFlow("verify", form({ token }), undefined, deps);
const tokenFrom = message => new URLSearchParams(new URL(message.text.match(/https?:\/\/\S+/)[0]).hash.slice(1)).get("token");
const account = email => owner(async () => (await query(`SELECT a.*,p.privacy_consent_at,p.marketing_consent,uss.member_profile_missing(a.id) missing,
  uss.format_member_number(a.member_number) public_number,
  ARRAY(SELECT r.code FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id WHERE ar.account_id=a.id ORDER BY r.code) roles
  FROM uss.accounts a LEFT JOIN uss.member_profiles p ON p.account_id=a.id WHERE a.email=$1`, [email]))[0]);
const audits = (id, action) => owner(async () => (await query("SELECT count(*)::int n FROM uss.audit_logs WHERE entity_id=$1 AND action=$2", [id, action]))[0].n);
// Part 3 floors the member resend cooldown at 10 minutes, so elapsed time is simulated rather than slept. Proofs are
// immutable (guard trigger); this test-only backdate pauses triggers for the one update, as in email-verification.test.mjs.
const age = (a, minutes) => owner(async () => {
  await query("UPDATE uss.notification_deliveries SET sent_at=sent_at-make_interval(mins=>$2) WHERE account_id=$1 AND sent_at IS NOT NULL", [a.id, minutes]);
  await query("SET session_replication_role=replica");
  try { await query("UPDATE uss.email_verification_tokens SET created_at=created_at-make_interval(mins=>$2) WHERE account_id=$1", [a.id, minutes]); }
  finally { await query("SET session_replication_role=origin"); }
});
const evidence = {};

before(async () => {
  await migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) },
    await loadMigrations(new URL("../database/migrations/", import.meta.url)));
  await pg.exec(`CREATE ROLE ${RUNTIME} NOLOGIN`);
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', `"${RUNTIME}"`));
  await pg.exec(`SET ROLE ${RUNTIME}`);
});
after(async () => { await pg.exec("RESET ROLE"); await pg.close(); });

test("1, 4, 5, 6, 7, 8, 9, 11: signup with an immediate provider session through first login and welcome", async () => {
  const email = "immediate@example.test";
  immediateSession = true; sent.length = 0;
  const signup = await register(email);
  assert.equal(signup.state, "verification_required"); assert.equal(signup.verificationMode, "link"); assert.equal(signup.verificationError, undefined);
  let a = await account(email);
  // 5: provisioned by the runtime role through 027 ensure_member_role; the runtime role cannot write roles directly.
  assert.equal(a.status, "pending_verification"); assert.deepEqual(a.roles, ["member"]);
  await assert.rejects(query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='super_admin'", [a.id]), { code: "42501" });
  // 4: privacy acknowledgment recorded once with its audit row; no marketing opt-in.
  assert.ok(a.privacy_consent_at); assert.equal(a.marketing_consent, false);
  assert.equal(await audits(a.id, "member.privacy_consent.accepted"), 1);
  // 8: permanent identifiers issued at provisioning.
  const { member_id, member_number, barcode_value, public_number, privacy_consent_at } = a;
  assert.match(public_number, /^USS-\d{6,}$/); assert.ok(member_id && barcode_value);
  // 6: verification email (mocked provider) + resend cooldown and quota. Part 3: a resend inside the 10-minute
  // cooldown is answered as "sent" with a countdown; the 3-per-24h member limit is answered as "limited".
  assert.equal(sent.length, 1); assert.equal(sent[0].to, email); const first = tokenFrom(sent[0]);
  const cooled = await resend(); assert.equal(cooled.state, "resend_sent"); assert.equal(cooled.emailStatus, "sent"); assert.ok(cooled.retryAfterSeconds >= 1);
  assert.equal(sent.length, 1, "a resend inside the cooldown sends nothing");
  await age(a, 11); assert.equal((await resend()).state, "resend_sent"); assert.equal(sent.length, 2);
  await age(a, 11); assert.equal((await resend()).state, "resend_sent"); assert.equal(sent.length, 3);
  await age(a, 11); const quota = await resend(); assert.equal(quota.state, "resend_sent"); assert.equal(quota.emailStatus, "limited");
  assert.equal(sent.length, 3, "cooldown and quota refusals send nothing");
  const latest = tokenFrom(sent.at(-1));
  // 7: a superseded token is refused, the latest activates once, replay never re-runs the transition.
  const stale = await verify(first); assert.equal(stale.state, "error");
  const ok = await verify(latest); assert.equal(ok.state, "verified"); assert.equal(ok.accountStatus, "active");
  const replay = await verify(latest); assert.notEqual(replay.state, "verified");
  a = await account(email);
  assert.equal(a.status, "active"); assert.ok(a.email_verified_at);
  assert.deepEqual({ member_id: a.member_id, member_number: a.member_number, barcode_value: a.barcode_value }, { member_id, member_number, barcode_value });
  await assert.rejects(owner(() => query("UPDATE uss.accounts SET member_number=member_number+1000 WHERE id=$1", [a.id])), /immutable/);
  // 9: sign out, then log in after verification.
  session = null;
  assert.deepEqual(await login(email), { state: "signed_in", returnTo: "/dashboard" });
  const wrong = await flow.executeAuthFlow("login", form({ email, password: "Wrong-password-1" }), undefined, deps);
  assert.equal(wrong.state, "error");
  // 4: consent survives the later login unchanged; marketing never implied.
  a = await account(email);
  assert.equal(a.privacy_consent_at.getTime(), privacy_consent_at.getTime()); assert.equal(a.marketing_consent, false);
  assert.ok(!a.missing.includes("privacyConsent"));
  // 11: exactly one welcome intent; replay and repeated job runs send it once.
  const welcomeRows = () => owner(() => query("SELECT status FROM uss.notification_deliveries WHERE account_id=$1 AND notification_type='member_welcome'", [a.id]));
  assert.equal((await welcomeRows()).length, 1);
  const job = { provider: fakeProvider, from: "USS Running <no-reply@example.test>", baseUrl: "http://localhost:3170" };
  sent.length = 0;
  await runNotificationJob(job); await runNotificationJob(job);
  assert.equal(sent.filter(m => m.to === email && /welcome|crew/i.test(m.subject)).length, 1);
  assert.deepEqual((await welcomeRows()).map(r => r.status), ["sent"]);
  evidence.immediate = { email, accountId: a.id };
});

test("2, 3 (P0): signup without an immediate session provisions, records consent and sends the link in one request; a duplicate discloses nothing", async () => {
  immediateSession = false; session = null; sent.length = 0;
  const fresh = await register("later@example.test");
  assert.equal(fresh.state, "verification_required"); assert.equal(fresh.verificationMode, "link");
  assert.equal(fresh.verificationError, undefined); assert.equal(fresh.requiresSignIn, undefined);
  let a = await account("later@example.test");
  assert.equal(a.status, "pending_verification"); assert.deepEqual(a.roles, ["member"]);
  assert.notEqual(a.privacy_consent_at, null, "the /join acknowledgment is recorded in the same request");
  assert.equal(await audits(a.id, "member.privacy_consent.accepted"), 1);
  const mine = () => sent.filter(m => m.to === "later@example.test");
  assert.equal(mine().length, 1, "the link is sent without pressing Resend");
  // 3: an existing email keeps today's anti-enumeration result: no sign-in attempt, no write, no email.
  session = null; const before = sent.length;
  const duplicate = await register(evidence.immediate.email);
  assert.deepEqual(duplicate, { state: "verification_required", email: evidence.immediate.email, requiresSignIn: true, emailStatus: "sent" });
  assert.equal(sent.length, before, "a duplicate signup sends no email");
  // Signing in while the signup link is still live sends nothing new, so the emailed link keeps working.
  session = null; const live = await login("later@example.test");
  assert.equal(live.state, "verification_required"); assert.equal(live.verificationError, undefined);
  assert.equal(mine().length, 1, "no second link while the first is unexpired");
  assert.equal((await verify(tokenFrom(mine().at(-1)))).state, "verified");
  session = null; assert.equal((await login("later@example.test")).state, "signed_in");
  a = await account("later@example.test");
  assert.equal(a.status, "active");
  assert.ok(!a.missing.includes("privacyConsent"), "onboarding skips the privacy step for a fresh signup");
});

test("P0: sign-in of a pending account sends a link automatically and keeps a live one", async () => {
  immediateSession = false; session = null; sent.length = 0;
  // Provider-only identity (e.g. created before P0): the first sign-in provisions it as pending.
  await fakeAuth.signUp.email({ email: "autolink@example.test", password: PASSWORD, name: "Auto Runner" });
  const mine = () => sent.filter(m => m.to === "autolink@example.test");
  const first = await login("autolink@example.test");
  assert.equal(first.state, "verification_required"); assert.equal(first.verificationError, undefined);
  assert.equal(mine().length, 1, "first sign-in sends the link");
  session = null; await login("autolink@example.test");
  assert.equal(mine().length, 1, "a live link is not replaced");
  // Replacing an expired link (cooldown = link lifetime) is covered in tests/email-verification.test.mjs.
  assert.equal((await verify(tokenFrom(mine().at(-1)))).state, "verified");
});

test("4: a provider-only account (the /api/auth bypass shape) is blocked as PROFILE_INCOMPLETE until it acknowledges", async () => {
  // Same state as a direct POST to the provider's sign-up/email followed by an app login: no /join consent step.
  immediateSession = true; sent.length = 0;
  await fakeAuth.signUp.email({ email: "bypass@example.test", password: PASSWORD, name: "Bypass Runner" });
  session = null; await login("bypass@example.test");
  // P0: the first sign-in of a pending account sends the link itself; Resend is now inside the cooldown.
  assert.equal(sent.filter(m => m.to === "bypass@example.test").length, 1);
  const cooled = await resend();
  assert.equal(cooled.state, "resend_sent"); assert.equal(cooled.emailStatus, "sent");
  assert.equal(sent.filter(m => m.to === "bypass@example.test").length, 1, "a resend inside the cooldown sends nothing");
  await verify(tokenFrom(sent.at(-1)));
  const a = await account("bypass@example.test");
  assert.equal(a.status, "active"); assert.equal(a.privacy_consent_at, null);
  // Give the account every other completion field so privacy is the only gap.
  await owner(async () => {
    await query("UPDATE uss.member_profiles SET phone='+12025550100',emergency_contact_name='Synthetic Contact',emergency_contact_phone='+12025550101' WHERE account_id=$1", [a.id]);
    const id = randomUUID();
    await query(`INSERT INTO uss.media_assets(id,storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose)
      VALUES($1,'memory-test',$2,'image/webp',100,512,512,$3,'member_avatar')`, [id, `member-avatars/${id}.webp`, a.id]);
    await query("UPDATE uss.member_profiles SET avatar_status='approved',avatar_media_id=$2 WHERE account_id=$1", [a.id, id]);
  });
  assert.deepEqual((await account("bypass@example.test")).missing, ["privacyConsent"]);
  // 030 routines are executable by the runtime role (the avatar decision calls member_privacy_acknowledged).
  assert.deepEqual(await query("SELECT uss.member_privacy_acknowledged($1) ok, uss.member_profile_missing($1) missing", [a.id]), [{ ok: false, missing: ["privacyConsent"] }]);
  await assert.rejects(requireCompleteMember(), { code: "PROFILE_INCOMPLETE" });
  // And the browser route that made this possible no longer forwards provider sign-up (tests/auth-provider-proxy.test.mjs).
  const policy = load("lib/auth/provider-proxy-policy.ts");
  assert.equal(policy.isBrowserAuthPostAllowed(["sign-up", "email"]), false);
  assert.equal(policy.isBrowserAuthPostAllowed(["sign-out"]), true);
});

test("10: Super Admin bootstrap is owner-only, needs an active verified account and closes after the first", async () => {
  const pending = await account("later@example.test");
  assert.equal(pending.status, "active");
  // Runtime role: refused outright.
  await assert.rejects(bootstrapSuperAdmin(query, evidence.immediate.email), { code: "42501" });
  await owner(async () => {
    assert.equal(await assertCitextInPublic(query), "public");
    const [unverified] = await query("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES('pending-owner','pending-owner@example.test') RETURNING email");
    assert.equal(await bootstrapSuperAdmin(query, unverified.email), "ROLE_TARGET_INELIGIBLE");
    assert.equal(await bootstrapSuperAdmin(query, "nobody@example.test"), "ROLE_TARGET_NOT_FOUND");
    await query("UPDATE uss.accounts SET status='suspended' WHERE email='bypass@example.test'");
    assert.equal(await bootstrapSuperAdmin(query, "bypass@example.test"), "ROLE_TARGET_INELIGIBLE");
    assert.equal(await bootstrapSuperAdmin(query, evidence.immediate.email), "OK");
    assert.equal(await bootstrapSuperAdmin(query, evidence.immediate.email), "ALREADY_BOOTSTRAPPED");
    assert.equal(await bootstrapSuperAdmin(query, "later@example.test"), "ROLE_BOOTSTRAP_CLOSED");
    assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE action='role.bootstrap'"))[0].n, 1);
  });
  assert.deepEqual((await account(evidence.immediate.email)).roles, ["member", "super_admin"]);
});
