import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";
import { loader } from "./frontend-loader.mjs";

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const one = async (text, params = []) => (await query(text, params))[0];
const transaction = (statements) => pg.transaction(async (tx) => {
  const results = [];
  for (const { text, params } of statements) results.push((await tx.query(text, params)).rows);
  return results;
});

let actor, expectedPermission;
let revalidations = 0;
// Dismissing the notice is a write: it asks for profile.update.self (reads keep profile.read.self).
async function dismiss() {
  const previous = expectedPermission;
  expectedPermission = "profile.update.self";
  try { return await dismissAppearanceNotice(); } finally { expectedPermission = previous; }
}
const load = loader({
  "@/lib/db": { query, getSql: () => ({ query: (text, params) => ({ text, params }), transaction }) },
  "@/lib/authz/guards": {
    requirePermission: async (permission) => {
      if (!actor) throw new Error("No active authorized account");
      assert.equal(permission, expectedPermission);
      return { account: actor, roles: actor.roles };
    },
  },
  "next/cache": { revalidatePath(path, type) {
    assert.deepEqual([path, type], ["/dashboard", "layout"]);
    revalidations++;
  } },
});
const { loadMemberAppearance } = load("lib/member/appearance-service.ts");
const { saveAppearance, dismissAppearanceNotice } = load("lib/member/appearance-actions.ts");
const { exportOwnData } = load("lib/data-rights/data-rights-repository.ts");

async function createMember({ gender = null, roles = ["member"] } = {}) {
  const email = randomUUID() + "@example.test";
  const { id } = await one(`
    INSERT INTO uss.accounts(auth_provider_user_id, email, status, email_verified_at)
    VALUES ($1, $2, 'active', now()) RETURNING id
  `, [randomUUID(), email]);
  for (const role of roles) {
    await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [id, role]);
  }
  await query("INSERT INTO uss.member_profiles(account_id, full_name, gender) VALUES ($1, 'Synthetic fixture', $2)", [id, gender]);
  return { id, email, roles };
}

const getState = async () => (await one("SELECT uss.appearance_feature_state() AS state")).state.uss_her;
const setRelease = async (account, enabled, version, reason = "Synthetic test only") =>
  (await one("SELECT uss.set_appearance_feature($1, 'uss_her', $2, $3, $4) AS result",
    [account.id, enabled, version, reason])).result;

async function ensureRelease(enabled) {
  const current = await getState();
  if (current.enabled !== enabled) assert.equal((await setRelease(fixture.root, enabled, current.version)).code, "OK");
}

const fixture = {};
const classic = { theme: "classic", cursorEffects: false, showNotice: false, staffPreview: false, settings: null };
const fields = (profile) => [profile.appearanceTheme, profile.cursorEffects, profile.appearanceNoticeSeenAt];
const receipt = (account) => one(`
  SELECT appearance_theme, cursor_effects, gender,
    uss.data_rights_utc(appearance_notice_seen_at) AS seen
  FROM uss.member_profiles WHERE account_id = $1
`, [account.id]);

before(async () => {
  const all = await loadMigrations(new URL("../database/migrations/", import.meta.url));
  await migrate({ query, transaction }, all.slice(0, -1));
  fixture.root = await createMember({ roles: ["member", "super_admin"] });
  fixture.member = await createMember({ gender: "female" });
  fixture.other = await createMember({ gender: "male" });
  actor = fixture.member;
  expectedPermission = "profile.read.self";
  fixture.legacyAppearance = await loadMemberAppearance();
  fixture.legacyExport = await exportOwnData(fixture.member.id, fixture.member.roles);
  await migrate({ query, transaction }, all);
});
after(async () => pg.close());

test("040 still serves the Classic shell and own export while 041 is unavailable", () => {
  assert.deepEqual(fixture.legacyAppearance, classic);
  assert.equal(fixture.legacyExport.out_code, "OK");
  assert.deepEqual(fields(fixture.legacyExport.out_data.profile), [null, null, null]);
});

test("041 defaults and validation keep preferences separate from gender", async () => {
  assert.deepEqual(await receipt(fixture.member),
    { appearance_theme: "automatic", cursor_effects: true, gender: "female", seen: null });
  await assert.rejects(query("UPDATE uss.member_profiles SET appearance_theme='pink' WHERE account_id=$1",
    [fixture.member.id]), /member_profiles_appearance_theme_check/);
  await assert.rejects(query("UPDATE uss.member_profiles SET cursor_effects=NULL WHERE account_id=$1",
    [fixture.member.id]), /null/i);
});

test("OFF hides the settings and notice; only a super admin receives the labelled staff preview", async () => {
  assert.equal((await getState()).enabled, false);
  expectedPermission = "profile.read.self";
  for (const preference of ["automatic", "classic", "her"]) {
    await query("UPDATE uss.member_profiles SET appearance_theme=$2 WHERE account_id=$1", [fixture.member.id, preference]);
    actor = fixture.member;
    assert.deepEqual(await loadMemberAppearance(), classic);
  }
  actor = await createMember({ roles: ["member", "admin"], gender: "female" });
  assert.deepEqual(await loadMemberAppearance(), classic);
  actor = fixture.root;
  assert.deepEqual(await loadMemberAppearance(), { ...classic, theme: "her", staffPreview: true });
  actor = null;
  assert.deepEqual(await loadMemberAppearance(), classic);
});

test("release changes are audited, versioned, and require active verified Super Admin", async () => {
  const { root, member } = fixture;
  const admin = await createMember({ roles: ["member", "admin"] });
  const version = (await getState()).version;
  assert.equal((await setRelease(member, true, version)).code, "APPEARANCE_SWITCH_FORBIDDEN");
  assert.equal((await setRelease(admin, true, version)).code, "APPEARANCE_SWITCH_FORBIDDEN");
  assert.equal((await setRelease(root, true, version, "no")).code, "APPEARANCE_SWITCH_INVALID");
  const result = await setRelease(root, true, version);
  assert.deepEqual([result.code, result.enabled, result.version], ["OK", true, version + 1]);
  assert.deepEqual(await setRelease(root, false, version),
    { code: "APPEARANCE_SWITCH_CONFLICT", version: version + 1 });
  assert.deepEqual(await one(`SELECT actor_account_id, change_summary FROM uss.audit_logs
    WHERE action='appearance.feature_changed' AND actor_account_id=$1`, [root.id]), {
    actor_account_id: root.id,
    change_summary: { feature: "uss_her", enabled: true, version: version + 1, reason: "Synthetic test only" },
  });
  assert.equal((await setRelease(root, false, version + 1)).code, "OK");
  await assert.rejects(query("DELETE FROM uss.appearance_feature_switches"));
});

test("ON resolves every automatic and explicit combination without a gender or resolution reason in the DTO", async () => {
  await ensureRelease(true);
  actor = await createMember();
  expectedPermission = "profile.read.self";
  for (const gender of [null, "female", "male", "non_binary", "prefer_not_to_say", "unknown"]) {
    for (const preference of ["automatic", "classic", "her"]) {
      const cursorEffects = preference !== "classic";
      await query("UPDATE uss.member_profiles SET gender=$2, appearance_theme=$3,cursor_effects=$4 WHERE account_id=$1",
        [actor.id, gender, preference, cursorEffects]);
      const result = await loadMemberAppearance();
      assert.deepEqual(result, {
        theme: preference === "automatic" ? (gender === "female" ? "her" : "classic") : preference,
        cursorEffects, showNotice: true, staffPreview: false, settings: { preference, cursorEffects },
      });
      assert.doesNotMatch(JSON.stringify(result), /gender|female|male|non_binary|prefer_not_to_say|unknown|reason/);
    }
  }
  actor = fixture.root;
  assert.equal((await loadMemberAppearance()).staffPreview, false);

});

test("save accepts only supported settings and never changes gender, another account, or a disabled release", async () => {
  await ensureRelease(true);
  actor = fixture.member;
  expectedPermission = "profile.update.self";
  const otherBefore = await receipt(fixture.other);
  const form = new FormData();
  form.set("appearanceTheme", "glow");
  assert.equal(await saveAppearance(form), "failed");
  form.set("appearanceTheme", "classic");
  form.append("appearanceTheme", "her");
  assert.equal(await saveAppearance(form), "failed");
  form.set("appearanceTheme", "classic");
  form.set("cursorEffects", "invalid");
  assert.equal(await saveAppearance(form), "failed");
  form.delete("cursorEffects");
  form.set("gender", "male");
  form.set("accountId", fixture.other.id);
  const before = revalidations;
  assert.equal(await saveAppearance(form), "saved");
  assert.equal(revalidations, before + 1);
  assert.deepEqual(await receipt(fixture.member),
    { appearance_theme: "classic", cursor_effects: false, gender: "female", seen: null });
  assert.deepEqual(await receipt(fixture.other), otherBefore);
  await setRelease(fixture.root, false, (await getState()).version);
  for (const persona of [fixture.member, fixture.root]) {
    actor = persona;
    form.set("appearanceTheme", "her");
    assert.equal(await saveAppearance(form), "failed");
  }
  actor = null;
  assert.equal(await saveAppearance(form), "uncertain");
  assert.equal(revalidations, before + 1);
});

test("only an eligible member dismissal stores the generic notice timestamp, once", async () => {
  await ensureRelease(false);
  await query("UPDATE uss.member_profiles SET appearance_theme='classic' WHERE account_id=$1", [fixture.member.id]);
  expectedPermission = "profile.read.self";
  actor = fixture.member;
  assert.equal(await dismiss(), false);
  assert.equal((await receipt(actor)).seen, null);
  await setRelease(fixture.root, true, (await getState()).version);
  assert.equal((await loadMemberAppearance()).showNotice, true);
  assert.deepEqual(await Promise.all([dismiss(), dismiss()]), [true, true]);
  const first = (await receipt(actor)).seen;
  assert.ok(first);
  assert.equal((await loadMemberAppearance()).showNotice, false);
  assert.equal(await dismiss(), true);
  assert.equal((await receipt(actor)).seen, first);
  actor = fixture.other;
  const otherSettings = new FormData();
  otherSettings.set("appearanceTheme", "her");
  otherSettings.set("cursorEffects", "on");
  expectedPermission = "profile.update.self";
  assert.equal(await saveAppearance(otherSettings), "saved");
  expectedPermission = "profile.read.self";
  assert.equal((await loadMemberAppearance()).theme, "her");
  assert.equal((await receipt(actor)).seen, null);
  assert.equal((await loadMemberAppearance()).showNotice, true);
  assert.equal(await dismiss(), true);
  assert.ok((await receipt(actor)).seen);
});

test("personal export and the 040 erasure workflow cover the appearance fields of the correct member", async () => {
  const { root } = fixture;
  const member = await createMember(), other = await createMember();
  await ensureRelease(true);
  for (const [subject, theme, cursor] of [[member, "classic", false], [other, "her", true]]) {
    actor = subject;
    expectedPermission = "profile.update.self";
    const form = new FormData();
    form.set("appearanceTheme", theme);
    if (cursor) form.set("cursorEffects", "on");
    assert.equal(await saveAppearance(form), "saved");
    expectedPermission = "profile.read.self";
    assert.equal(await dismiss(), true);
    const out = await exportOwnData(subject.id, subject.roles);
    assert.equal(out.out_code, "OK");
    assert.deepEqual(fields(out.out_data.profile), [theme, cursor, (await receipt(subject)).seen]);
  }
  const req = await one("SELECT * FROM uss.request_account_deletion($1,ARRAY['member'],NULL,$2)", [member.id, member.email]);
  assert.equal(req.out_code, "OK");
  const approved = await one(`SELECT * FROM uss.decide_account_deletion($1,ARRAY['super_admin'],$2,
    'approve',$3,'Synthetic request approved')`, [root.id, req.out_data.id, req.out_data.version]);
  assert.equal(approved.out_code, "OK");
  const erased = await one("SELECT * FROM uss.execute_account_deletion($1,$2,$3)", [root.id, req.out_data.id, approved.out_data.version]);
  assert.equal(erased.out_code, "OK");
  assert.equal(await receipt(member), undefined);
  assert.ok((await receipt(other)).seen);
  actor = member;
  expectedPermission = "profile.read.self";
  assert.equal(await dismiss(), false);
});

test("the canonical runtime grants allow the two routines and keep the switch table protected", async () => {
  await pg.exec("CREATE ROLE appearance_runtime_test NOLOGIN");
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', '"appearance_runtime_test"'));
  const privileges = await one(`SELECT
    has_table_privilege('appearance_runtime_test', 'uss.appearance_feature_switches', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS table_access,
    has_function_privilege('appearance_runtime_test', 'uss.appearance_feature_state()', 'EXECUTE') AS reader,
    has_function_privilege('appearance_runtime_test', 'uss.set_appearance_feature(uuid,text,boolean,integer,text)', 'EXECUTE') AS setter`);
  assert.deepEqual(privileges, { table_access: false, reader: true, setter: true });
});
