// D2.9 System Settings: real server actions + services against PGlite with synthetic accounts.
// Covers direct server-action invocation by every role, validation, DB-level bypass attempts,
// optimistic concurrency, audit, enqueue-time snapshot and contact/social links. No email is sent.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";

const require = createRequire(import.meta.url), ts = require("typescript");
const pg = new PGlite({ extensions: { citext, pgcrypto } });
let current = null;
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const sql = { query: (text, params = []) => ({ text, params }), transaction: (statements, opts) => { assert.equal(opts.isolationLevel, "ReadCommitted"); return pg.transaction(async tx => { const out = []; for (const q of statements) out.push((await tx.query(q.text, q.params)).rows); return out; }); } };
const modules = new Map();
function load(file) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file).exports;
  const m = { exports: {} };
  modules.set(file, m);
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const req = s => {
    if (s === "server-only") return {};
    // 037: signed in just now unless a test sets globalThis.__ussSessionStart.
    if (s === "@/lib/auth/session") return { getSessionStartedAt: async () => globalThis.__ussSessionStart===undefined?new Date().toISOString():globalThis.__ussSessionStart };
    if (s === "@/lib/db") return { query, getSql: () => sql };
    if (s === "./account-provisioning") return { getCurrentAccount: async () => current };
    if (s.startsWith("@/")) return load(resolve(s.slice(2) + ".ts"));
    if (s.startsWith(".")) return load(resolve(dirname(file), s + ".ts"));
    return require(s);
  };
  vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(req, m, m.exports);
  return m.exports;
}
const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));
before(async () => { await migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, migrations); });
after(async () => pg.close());
const actions = load("features/settings-cms/settings-actions.ts");
const service = load("lib/settings/settings-service.ts");

async function account(status = "active", role = "member") {
  const a = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,CASE WHEN $3 IN ('active','suspended','deactivated') THEN now() END) RETURNING *", [randomUUID(), randomUUID() + "@example.test", status]))[0];
  if (role !== "member") await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, role]);
  return { id: a.id, email: a.email, status: a.status, emailVerifiedAt: a.email_verified_at };
}
const as = async (status, role) => (current = await account(status, role));
const version = key => query("SELECT version FROM uss.notification_templates WHERE key=$1", [key]).then(rows => rows[0]?.version ?? 0);
const audits = (actor, action) => query("SELECT * FROM uss.audit_logs WHERE actor_account_id=$1 AND action=$2", [actor.id, action]);

test("every settings server action denies anonymous, unverified, suspended, member and admin callers", async () => {
  const cases = [
    ["anonymous", async () => { current = null; }],
    ["unverified", () => as("pending_verification", "super_admin")],
    ["suspended super admin", () => as("suspended", "super_admin")],
    ["deactivated super admin", () => as("deactivated", "super_admin")],
    ["member", () => as("active", "member")],
    ["admin", () => as("active", "admin")],
  ];
  for (const [name, become] of cases) {
    await become();
    assert.deepEqual(await actions.publishEmailSettings("member_welcome", 0, { headline: "Hi" }), { ok: false, code: "SETTINGS_FORBIDDEN" }, name);
    assert.deepEqual(await actions.previewEmailSettings("member_welcome", {}), { ok: false, code: "SETTINGS_FORBIDDEN" }, name);
    assert.deepEqual(await actions.saveContactSettings({ contactEmail: "x@example.test", instagram: "https://a.example", strava: "https://b.example" }, null), { ok: false, code: "SETTINGS_FORBIDDEN" }, name);
    await assert.rejects(service.readSettings(), error => error.code === "SETTINGS_FORBIDDEN", name);
  }
  assert.equal(await version("member_welcome"), 0, "nothing was written");
  assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE action='email_template.published'"))[0].n, 0);
});

test("super admin reads defaults, previews without writing, and publishes audited versioned copy", async () => {
  const root = await as("active", "super_admin");
  const snapshot = await service.readSettings();
  assert.deepEqual(snapshot.templates.map(t => [t.key, t.version]), [["member_welcome", 0], ["registration_confirmed", 0], ["registration_waitlisted", 0], ["registration_cancelled", 0]]);
  assert.equal(snapshot.contact.source, "default");
  assert.equal(snapshot.contact.contactEmail, "hello@ussrunning.com");
  assert.equal(snapshot.contact.whatsappChannel, undefined);
  assert.equal(snapshot.contact.whatsappContact, undefined);

  const preview = await actions.previewEmailSettings("member_welcome", { headline: "Welcome, {firstName}." });
  assert.equal(preview.ok, true);
  assert.match(preview.content.html, /Welcome, Preview\./);
  assert.equal(await version("member_welcome"), 0, "preview never writes");
  const t1 = await actions.previewEmailSettings("verification", { headline: "ignored" });
  assert.equal(t1.ok, true);
  assert.match(t1.content.text, /Never share your verification link/);
  assert.doesNotMatch(t1.content.html, /ignored/);

  const published = await actions.publishEmailSettings("member_welcome", 0, { headline: "  Welcome, {firstName}.  ", story: "" });
  assert.deepEqual(published, { ok: true, key: "member_welcome", version: 1, copy: { headline: "Welcome, {firstName}." } });
  const [audit] = await audits(root, "email_template.published");
  assert.equal(audit.change_summary.template, "member_welcome");
  assert.equal(audit.change_summary.version, 1);
  assert.deepEqual(audit.change_summary.changedFields, ["headline"]);
  assert.equal((await service.readSettings()).templates[0].version, 1);
});

test("stale editors conflict instead of overwriting", async () => {
  await as("active", "super_admin");
  const v = await version("registration_waitlisted");
  assert.equal((await actions.publishEmailSettings("registration_waitlisted", v, { headline: "First" })).ok, true);
  assert.deepEqual(await actions.publishEmailSettings("registration_waitlisted", v, { headline: "Second" }), { ok: false, code: "SETTINGS_CONFLICT" });
  const [row] = await query("SELECT editable_copy FROM uss.notification_templates WHERE key='registration_waitlisted'");
  assert.deepEqual(row.editable_copy, { headline: "First" });
});

test("malicious or invalid copy, templates and versions are rejected before and inside the database", async () => {
  const root = await as("active", "super_admin");
  const attempts = [
    ["verification", 0, { headline: "Hijack T1" }],
    ["member_welcome", 0, { href: "https://evil.example" }],
    ["member_welcome", 0, { headline: "<script>alert(1)</script>" }],
    ["member_welcome", 0, { story: "Visit https://evil.example now" }],
    ["member_welcome", 0, { story: "javascript:alert(1)" }],
    ["member_welcome", 0, { story: "mail me at a@b.example" }],
    ["member_welcome", 0, { headline: "Hi {token}" }],
    ["registration_confirmed", 0, { headline: "Hi {firstName}" }],
    ["member_welcome", 0, { headline: "x".repeat(71) }],
    ["member_welcome", 0, "not an object"],
    ["member_welcome", -1, { headline: "ok" }],
    ["member_welcome", "1", { headline: "ok" }],
    ["../../etc", 0, { headline: "ok" }],
  ];
  const before = await query("SELECT key,version,editable_copy FROM uss.notification_templates ORDER BY key");
  for (const [template, expected, copy] of attempts) {
    const result = await actions.publishEmailSettings(template, expected, copy);
    assert.equal(result.ok, false, JSON.stringify([template, copy]));
    assert.equal(result.code, "SETTINGS_INVALID", JSON.stringify([template, copy]));
  }
  assert.deepEqual(await query("SELECT key,version,editable_copy FROM uss.notification_templates ORDER BY key"), before);
  const linkIssue = await actions.publishEmailSettings("member_welcome", 0, { story: "www.evil.example" });
  assert.deepEqual(linkIssue.issues, { story: "LINK" }, "field-level reason for the editor");

  // Direct SQL calls (bypassing the TypeScript validator) are rejected by the routine itself.
  const direct = (actor, key, v, copy) => query("SELECT uss.publish_email_copy($1,$2,$3,$4::jsonb) AS code", [actor, key, v, JSON.stringify(copy)]).then(r => r[0].code);
  const v = await version("registration_cancelled");
  for (const copy of [{ headline: "<b>x</b>" }, { story: "https://evil.example" }, { story: "evil.com" }, { story: "a@b.example" }, { headline: "{firstName}" }, { headline: "x".repeat(71) }, { ctaLabel: 7 }, { link: "x" }, { headline: "line\nbreak" }]) {
    assert.equal(await direct(root.id, "registration_cancelled", v, copy), "SETTINGS_INVALID", JSON.stringify(copy));
  }
  assert.equal(await direct(root.id, "verification", 0, {}), "SETTINGS_INVALID");
  const admin = await account("active", "admin");
  assert.equal(await direct(admin.id, "registration_cancelled", v, { headline: "Ok" }), "SETTINGS_FORBIDDEN");
  assert.equal(await direct(null, "registration_cancelled", v, { headline: "Ok" }), "SETTINGS_FORBIDDEN");
  const suspended = await account("suspended", "super_admin");
  assert.equal(await direct(suspended.id, "registration_cancelled", v, { headline: "Ok" }), "SETTINGS_FORBIDDEN");
  assert.equal(await direct(root.id, "registration_cancelled", v, { headline: "See you at {eventTitle}" }), "SETTINGS_PUBLISHED");
});

test("runtime role cannot write templates directly; only the audited routine", async () => {
  await query("CREATE ROLE settings_runtime");
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', "settings_runtime"));
  const root = await account("active", "super_admin");
  await query("SET ROLE settings_runtime");
  try {
    await assert.rejects(query("UPDATE uss.notification_templates SET editable_copy='{\"headline\":\"<script>\"}'"));
    await assert.rejects(query("INSERT INTO uss.notification_templates(key,notification_type,subject_template,body_template) VALUES('member_welcome','member_welcome','x','x')"));
    const v = (await query("SELECT version FROM uss.notification_templates WHERE key='member_welcome'"))[0].version;
    assert.equal((await query("SELECT uss.publish_email_copy($1,'member_welcome',$2,'{\"story\":\"Runtime path works.\"}'::jsonb) AS code", [root.id, v]))[0].code, "SETTINGS_PUBLISHED");
  } finally {
    await query("RESET ROLE");
  }
});

test("published copy is frozen into newly queued messages only", async () => {
  await as("active", "super_admin");
  const member = await account("active", "member");
  const event = (await query("INSERT INTO uss.events(slug,title,starts_at,ends_at,status) VALUES($1,'Settings Run',now()+interval '2 days',now()+interval '3 days','registration_open') RETURNING *", [randomUUID()]))[0];
  const v = await version("registration_confirmed");
  const reg = (await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING *", [event.id, member.id]))[0];
  const [old] = await query("SELECT payload FROM uss.notification_deliveries WHERE registration_id=$1", [reg.id]);
  assert.equal((await actions.publishEmailSettings("registration_confirmed", v, { headline: "New crew copy" })).ok, true);
  const second = await account("active", "member");
  const reg2 = (await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING *", [event.id, second.id]))[0];
  const [fresh] = await query("SELECT payload FROM uss.notification_deliveries WHERE registration_id=$1", [reg2.id]);
  assert.notEqual(old.payload.presentation.copy.headline, "New crew copy");
  assert.equal(fresh.payload.presentation.copy.headline, "New crew copy");
  // Snapshot is immutable afterwards (envelope replay safety).
  await assert.rejects(query("UPDATE uss.notification_deliveries SET template_version=1 WHERE registration_id=$1", [reg2.id]));
});

test("contact and social links reuse the validated, audited footer content and refuse unsafe values", async () => {
  const root = await as("active", "super_admin");
  const good = { contactEmail: "crew@ussrunning.com", instagram: "https://www.instagram.com/ussrunning", strava: "https://www.strava.com/clubs/uss" };
  for (const links of [
    { ...good, instagram: "javascript:alert(1)" },
    { ...good, strava: "http://www.strava.com/clubs/uss" },
    { ...good, instagram: "https://user:pw@instagram.com/x" },
    { ...good, contactEmail: "not-an-email" },
    { ...good, contactEmail: "a@b.example\"><script>" },
    { ...good, whatsappChannel: "https://chat.whatsapp.com/SyntheticInvite123" },
    { ...good, whatsappChannel: "http://whatsapp.com/channel/0000SyntheticChannel" },
    { ...good, whatsappChannel: "https://whatsapp.com.example.test/channel/0000SyntheticChannel" },
    { ...good, whatsappChannel: "https://whatsapp.com/channel/0000Synthetic?x=1" },
    { ...good, whatsappContact: "https://wa.me/+620000000000" },
    { ...good, whatsappContact: "https://wa.me/62 000 000 000" },
    { ...good, whatsappContact: "https://wa.me/62-000-000-000" },
    { ...good, whatsappContact: "https://api.whatsapp.com/send?phone=620000000000" },
    { ...good, whatsappContact: "https://wa.me/0812000000" },
    { ...good, whatsapp: "https://chat.whatsapp.com/SyntheticInvite123" },
    { ...good, extra: "x" },
    { contactEmail: "crew@ussrunning.com" },
    "string",
  ]) {
    const result = await actions.saveContactSettings(links, null);
    assert.equal(result.ok, false, JSON.stringify(links));
    assert.equal(result.code, "SETTINGS_INVALID", JSON.stringify(links));
  }
  const saved = await actions.saveContactSettings(good, null);
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.deepEqual(saved.contact, good);
  const whatsappChannel = "https://whatsapp.com/channel/0000SyntheticChannel";
  const whatsappContact = "https://wa.me/620000000000";
  const linked = await actions.saveContactSettings({ ...good, whatsappChannel: " https://www.whatsapp.com/channel/0000SyntheticChannel/ ", whatsappContact: ` ${whatsappContact} ` }, saved.version);
  assert.equal(linked.ok, true, JSON.stringify(linked));
  assert.deepEqual(linked.contact, { ...good, whatsappChannel, whatsappContact }, "trimmed and normalized to one canonical form");
  const preserved = await actions.saveContactSettings(good, linked.version);
  assert.deepEqual(preserved.contact, { ...good, whatsappChannel, whatsappContact }, "omitted keys keep the published links");
  const publicFooter = load("lib/site-content/site-service.ts");
  const footerPayload = (await publicFooter.getPublicSiteContent("footer.global")).payload;
  assert.equal(footerPayload.whatsappChannel, whatsappChannel);
  assert.equal(footerPayload.whatsappContact, whatsappContact);
  assert.equal((await actions.previewEmailSettings("member_welcome", {})).ok, true);
  const cleared = await actions.saveContactSettings({ ...good, whatsappChannel: " ", whatsappContact }, preserved.version);
  assert.deepEqual(cleared.contact, { ...good, whatsappContact }, "an empty channel hides only the channel");
  assert.equal((await publicFooter.getPublicSiteContent("footer.global")).payload.whatsappChannel, undefined);
  const republished = await actions.saveContactSettings({ ...good, whatsappChannel, whatsappContact: "" }, cleared.version);
  assert.deepEqual(republished.contact, { ...good, whatsappChannel }, "an empty contact hides only the contact");
  assert.equal(republished.ok, true, JSON.stringify(republished));
  const snapshot = await service.readSettings();
  assert.equal(snapshot.contact.source, "published");
  assert.equal(snapshot.contact.contactEmail, "crew@ussrunning.com");
  assert.ok((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE actor_account_id=$1 AND entity_type='site_content'", [root.id]))[0].n >= 1, "audited by site content");
  // Stale editor.
  assert.deepEqual(await actions.saveContactSettings({ ...good, contactEmail: "late@ussrunning.com" }, null), { ok: false, code: "SETTINGS_CONFLICT" });
  // Someone else's unpublished website draft is never published by Settings.
  const siteService = load("lib/site-content/site-service.ts");
  const managed = await siteService.getManagedSiteContent({ key: "footer.global" });
  await siteService.updateSiteContentDraft({ key: "footer.global", expectedVersion: managed.version, payload: { ...managed.payload, tagline: "Unreviewed draft" } });
  const fresh = await service.readSettings();
  assert.equal(fresh.contact.draftPending, true);
  assert.deepEqual(await actions.saveContactSettings(good, fresh.contact.footerVersion), { ok: false, code: "SETTINGS_FOOTER_DRAFT_PENDING" });
  // New intents snapshot the published footer links.
  const member = await account("active", "member");
  const event = (await query("INSERT INTO uss.events(slug,title,starts_at,ends_at,status) VALUES($1,'Footer Run',now()+interval '2 days',now()+interval '3 days','registration_open') RETURNING *", [randomUUID()]))[0];
  const reg = (await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'waitlisted') RETURNING *", [event.id, member.id]))[0];
  const [n] = await query("SELECT payload FROM uss.notification_deliveries WHERE registration_id=$1", [reg.id]);
  assert.deepEqual(n.payload.presentation.footer, { contactEmail: "crew@ussrunning.com", instagram: good.instagram, strava: good.strava });
});

test("server action results never leak internals", async () => {
  await as("active", "super_admin");
  const result = await actions.publishEmailSettings("member_welcome", 999999, { headline: "Conflict" });
  assert.deepEqual(result, { ok: false, code: "SETTINGS_CONFLICT" });
  assert.doesNotMatch(JSON.stringify(result), /select|uss\.|stack|error/i);
});
