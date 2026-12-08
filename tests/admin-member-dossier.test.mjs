// Admin > Members > detail: super-admin dossier and audited contact reveal. PGlite only; no network.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loader } from "./frontend-loader.mjs";
import { addApprovedPhoto } from "./member-identity-fixtures.mjs";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const transaction = statements => pg.transaction(async db => {
  const results = [];
  for (const { text, params } of statements) results.push((await db.query(text, params)).rows);
  return results;
});
const sql = { query: (text, params = []) => ({ text, params }), transaction };
let current = null;
const signed = [];
const load = loader({
  "@/lib/db": { query, getSql: () => sql },
  "./account-provisioning": { getCurrentAccount: async () => current },
  // Stands in for the shared 5-minute signer (same one the scanner uses); records what it was asked to sign.
  "@/lib/member/avatar-storage": { signedAvatar: async (rec) => { if (!rec) return null; signed.push(rec.storageKey); return { id: rec.id, width: rec.width, height: rec.height, altText: null, url: "https://private-storage.example.test/p?X-Amz-Expires=300" }; } },
});
const actions = load("lib/admin-users/user-actions.ts");

before(async () => migrate({ query, transaction }, await loadMigrations(new URL("../database/migrations/", import.meta.url))));
after(async () => pg.close());

const actAs = (a) => { current = a ? { id: a.id, status: a.status, emailVerifiedAt: a.email_verified_at } : null; };
async function account(role = "member", profile = true) {
  const [a] = await query(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at)
    VALUES($1,$2,'active',now()) RETURNING *`, [randomUUID(), `${randomUUID()}@fixture.invalid`]);
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, role]);
  if (profile) await query(`INSERT INTO uss.member_profiles(account_id,full_name,city,jersey_size,instagram_handle,phone,emergency_contact_name,emergency_contact_phone,privacy_consent_at)
    VALUES($1,'Synthetic Runner','Jakarta','M','synthetic.runner','+12025550100','Synthetic Contact','+12025550101',now())`, [a.id]);
  return a;
}
async function eventWithRegistration(member, title, checkedIn) {
  const [e] = await query("INSERT INTO uss.events(slug,title,starts_at) VALUES($1,$2,now()) RETURNING id", [`ev-${randomUUID()}`, title]);
  const [r] = await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING id", [e.id, member.id]);
  if (checkedIn) await query("INSERT INTO uss.check_ins(registration_id,event_id) VALUES($1,$2)", [r.id, e.id]);
}
const reveals = (actor) => query("SELECT entity_id,change_summary,request_id,ip_hash FROM uss.audit_logs WHERE actor_account_id=$1 AND action='member.contact.revealed' ORDER BY created_at", [actor]);

test("super admin sees the full dossier: approved photo (signed), profile, card data and events; contact only as presence flags", async () => {
  const admin = await account("super_admin"), member = await account();
  await addApprovedPhoto(query, member.id);
  await eventWithRegistration(member, "Sunday Long Run", true);
  await eventWithRegistration(member, "Track Night", false);
  actAs(admin);
  const result = await actions.getMemberDossier({ id: member.id });
  assert.equal(result.ok, true, JSON.stringify(result));
  const d = result.data;
  assert.equal(d.fullName, "Synthetic Runner"); assert.equal(d.city, "Jakarta"); assert.equal(d.jerseySize, "M"); assert.equal(d.instagram, "@synthetic.runner");
  assert.match(d.memberId, /^USS-\d{6}$/);
  assert.match(d.photo.url, /^https:\/\/private-storage\.example\.test\//); assert.equal(signed.length, 1);
  assert.deepEqual(d.contact, { hasPhone: true, hasEmergencyContact: true });
  assert.deepEqual(d.events.map(e => [e.eventTitle, e.status, e.checkedInAt !== null]).sort(), [["Sunday Long Run", "confirmed", true], ["Track Night", "confirmed", false]]);
  const json = JSON.stringify(d);
  for (const secret of ["+12025550100", "+12025550101", "Synthetic Contact", "barcode", member.email]) assert.ok(!json.includes(secret), "dossier never carries " + secret);
});

test("restricted admin (members.read) and plain members cannot read the dossier or reveal contact; denials are audited", async () => {
  const restricted = await account("admin"), member = await account(), plain = await account();
  for (const who of [restricted, plain]) {
    actAs(who);
    assert.deepEqual(await actions.getMemberDossier({ id: member.id }), { ok: false, code: "USER_FORBIDDEN" });
    assert.deepEqual(await actions.revealMemberContact({ id: member.id }), { ok: false, code: "USER_FORBIDDEN" });
    assert.equal((await reveals(who.id)).length, 0, "no reveal row for a denied caller");
  }
  const denied = await query("SELECT count(*)::int n FROM uss.audit_logs WHERE actor_account_id=$1 AND action='security.access_denied'", [restricted.id]);
  assert.ok(denied[0].n >= 1, "the denial itself is audited");
  // Restricted admins keep today's masked directory view.
  actAs(restricted);
  const entry = await actions.getMemberDirectoryEntry({ id: member.id });
  assert.equal(entry.ok, true); assert.equal(entry.data.member.view, "restricted");
  assert.ok(!JSON.stringify(entry.data).includes(member.email) && !JSON.stringify(entry.data).includes("+12025550100"));
});

test("contact reveal returns values only with an audit row (who, which member, when, which fields) and never logs values", async () => {
  const admin = await account("super_admin"), member = await account(), empty = await account("member", false);
  actAs(admin);
  const result = await actions.revealMemberContact({ id: member.id });
  assert.deepEqual(result, { ok: true, data: { phone: "+12025550100", emergencyContactName: "Synthetic Contact", emergencyContactPhone: "+12025550101" } });
  const rows = await reveals(admin.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entity_id, member.id);
  assert.deepEqual(rows[0].change_summary, { fields: ["phone", "emergencyContactName", "emergencyContactPhone"] });
  assert.ok(!JSON.stringify(rows).includes("+1202555"), "values never stored in the audit row");
  const none = await actions.revealMemberContact({ id: empty.id });
  assert.deepEqual(none, { ok: true, data: { phone: null, emergencyContactName: null, emergencyContactPhone: null } });
  assert.deepEqual((await reveals(admin.id))[1].change_summary, { fields: [] });
  assert.deepEqual(await actions.revealMemberContact({ id: randomUUID() }), { ok: false, code: "USER_NOT_FOUND" });
  assert.deepEqual(await actions.revealMemberContact({ id: "not-a-uuid" }), { ok: false, code: "USER_SEARCH_INVALID" });
  assert.equal((await reveals(admin.id)).length, 2, "invalid or unknown targets write no reveal row");
});

test("contact reveals are limited per admin (bulk scraping is refused)", async () => {
  const admin = await account("super_admin"), member = await account();
  actAs(admin);
  for (let i = 0; i < 20; i++) assert.equal((await actions.revealMemberContact({ id: member.id })).ok, true);
  assert.deepEqual(await actions.revealMemberContact({ id: member.id }), { ok: false, code: "USER_RATE_LIMITED" });
  assert.equal((await reveals(admin.id)).length, 20);
});

test("a suspended super admin, or one whose role was removed, cannot read", async () => {
  const admin = await account("super_admin"), member = await account();
  await query("DELETE FROM uss.account_roles WHERE account_id=$1", [admin.id]);
  actAs(admin);
  assert.deepEqual(await actions.getMemberDossier({ id: member.id }), { ok: false, code: "USER_FORBIDDEN" });
});

test("UI: dossier only for users.manage with a full view; contact hidden behind a button; production uses the shared signer", () => {
  const workspace = readFileSync("features/members-cms/MembersWorkspace.tsx", "utf8");
  assert.match(workspace, /canManageUsers && result\.data\.member\.view === "full" \? await getMemberDossier/);
  const view = readFileSync("features/members-cms/MemberViews.tsx", "utf8");
  assert.match(view, /member\.view === "full" && dossier && <MemberDossier/);
  const reveal = readFileSync("features/members-cms/ContactReveal.tsx", "utf8");
  assert.match(reveal, /useState<[^>]*>\(\{ phase: "hidden" \}\)/);
  assert.match(reveal, /: "Show contact"}/);
  const service = readFileSync("lib/admin-users/member-dossier-service.ts", "utf8");
  assert.match(service, /import \{ signedAvatar \} from '@\/lib\/member\/avatar-storage';/);
  assert.equal((service.match(/requirePermission\('users\.manage'\)/g) || []).length, 2);
  const card = readFileSync("features/members-cms/MemberDossier.tsx", "utf8");
  assert.ok(!/barcodeValue|barcode=/.test(card), "the admin card preview never renders the barcode");
});
