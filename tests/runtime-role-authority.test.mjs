// AUDIT P2-3: the runtime grants template narrows role administration and account writes.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loader } from "./frontend-loader.mjs";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const transaction = statements => pg.transaction(async db => {
  const results = [];
  for (const { text, params } of statements) results.push((await db.query(text, params)).rows);
  return results;
});
const sql = { query: (text, params = []) => ({ text, params }), transaction };
const load = loader({ "@/lib/db": { query, getSql: () => sql } });
const { provisionAuthenticatedIdentity } = load("lib/auth/account-repository.ts");
const denied = (promise, code = "42501") => assert.rejects(promise, error => error.code === code);
let root;

async function ownerAccount(role, status = "active") {
  const [account] = await query(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at)
    VALUES($1,$2,$3,CASE WHEN $3='active' THEN now() END) RETURNING *`, [randomUUID(), `${randomUUID()}@fixture.invalid`, status]);
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [account.id, role]);
  return account;
}
const roles = async id => (await query(`SELECT r.code FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
  WHERE ar.account_id=$1 ORDER BY r.code`, [id])).map(row => row.code);
async function asRuntime(fn) {
  await pg.exec("SET ROLE p2_runtime");
  try { return await fn(); } finally { await pg.exec("RESET ROLE"); }
}

before(async () => {
  await migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) },
    await loadMigrations(new URL("../database/migrations/", import.meta.url)));
  root = await ownerAccount("super_admin");
  await pg.exec("CREATE ROLE p2_runtime NOLOGIN; CREATE ROLE p2_other NOLOGIN; GRANT USAGE ON SCHEMA uss TO p2_other");
  // Simulate a role that already received the pre-027 template, then apply the current template on top.
  await pg.exec('GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA uss TO p2_runtime');
  await pg.exec(readFileSync("database/runtime-grants.sql", "utf8").replaceAll(':"app_role"', '"p2_runtime"'));
});
after(() => pg.close());

test("runtime role keeps provisioning, verification, lifecycle, role routines and row locks", async () => {
  const target = await ownerAccount("member", "active");
  await asRuntime(async () => {
    const account = await provisionAuthenticatedIdentity({ providerUserId: `p2-${randomUUID()}`, email: "p2-runtime@fixture.invalid", name: "P2 Runtime" });
    assert.equal(account.status, "pending_verification");
    assert.deepEqual(await roles(account.id), ["member"]);
    assert.equal((await provisionAuthenticatedIdentity({ providerUserId: (await query("SELECT auth_provider_user_id FROM uss.accounts WHERE id=$1", [account.id]))[0].auth_provider_user_id,
      email: "p2-runtime@fixture.invalid", name: "Changed" })).id, account.id);
    assert.deepEqual(await roles(account.id), ["member"]);
    // Email verification activation (lib/auth/account-status.ts and uss.consume_email_verification).
    await query("UPDATE uss.accounts SET status='active',email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1", [account.id]);
    // Runtime row locks used by identity, pass and lifecycle transactions.
    await query("SELECT id FROM uss.accounts WHERE id=$1 FOR UPDATE", [account.id]);
    await query(`SELECT ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
      WHERE ar.account_id=$1 FOR SHARE OF ar,r`, [account.id]);
    await query("SELECT id FROM uss.roles WHERE code='super_admin' FOR UPDATE");
    // BE-17 lifecycle (invoker) and BE-18 role administration (definer) still work.
    const version = (await query("SELECT version FROM uss.accounts WHERE id=$1", [target.id]))[0].version;
    assert.equal((await query("SELECT * FROM uss.manage_account($1,$2,'suspend',$3,'Runtime safe reason')", [root.id, target.id, version]))[0].code, "OK");
    const next = (await query("SELECT version FROM uss.accounts WHERE id=$1", [account.id]))[0].version;
    assert.equal((await query("SELECT * FROM uss.manage_role($1,$2,'grant','admin',$3,'Runtime grant reason')", [root.id, account.id, next]))[0].code, "OK");
    assert.deepEqual(await roles(account.id), ["admin", "member"]);
    const after = (await query("SELECT version FROM uss.accounts WHERE id=$1", [account.id]))[0].version;
    assert.equal((await query("SELECT * FROM uss.manage_role($1,$2,'revoke','admin',$3,'Runtime revoke reason')", [root.id, account.id, after]))[0].code, "OK");
    assert.deepEqual(await roles(account.id), ["member"]);
  });
});

test("runtime role cannot write role tables or identity columns directly", async () => {
  const member = await ownerAccount("member");
  await asRuntime(async () => {
    await denied(query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='super_admin'", [member.id]));
    await denied(query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='member' ON CONFLICT DO NOTHING", [member.id]));
    await denied(query("UPDATE uss.account_roles SET role_id=(SELECT id FROM uss.roles WHERE code='super_admin') WHERE account_id=$1", [member.id]));
    await denied(query("UPDATE uss.account_roles SET granted_at=now() WHERE account_id=$1", [member.id]));
    await denied(query("DELETE FROM uss.account_roles WHERE account_id=$1", [member.id]));
    await denied(query("INSERT INTO uss.roles(code,name) VALUES('shadow_admin','Shadow')"));
    await denied(query("UPDATE uss.roles SET code='member' WHERE code='admin'"));
    await denied(query("UPDATE uss.roles SET description='changed' WHERE code='admin'"));
    await denied(query("UPDATE uss.accounts SET email='takeover@fixture.invalid' WHERE id=$1", [member.id]));
    await denied(query("UPDATE uss.accounts SET version=version+1,display_name='x' WHERE id=$1", [member.id]));
    await denied(query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,'pre-active@fixture.invalid','active',now())", [randomUUID()]));
    await denied(query("SELECT * FROM uss.bootstrap_super_admin($1,'Runtime bootstrap attempt')", [member.id]));
    // The baseline routine can only ever assign 'member'.
    assert.equal((await query("SELECT uss.ensure_member_role($1) AS added", [member.id]))[0].added, false);
    assert.equal((await query("SELECT uss.ensure_member_role($1) AS added", [randomUUID()]))[0].added, false);
  });
  assert.deepEqual(await roles(member.id), ["member"]);
  await pg.exec("SET ROLE p2_other");
  try { await denied(query("SELECT uss.ensure_member_role($1)", [member.id])); } finally { await pg.exec("RESET ROLE"); }
});

test("owner and migrations keep full authority over role reference data", async () => {
  await query("UPDATE uss.roles SET description=description WHERE code='member'");
  const member = await ownerAccount("member");
  await query("UPDATE uss.account_roles SET granted_at=granted_at WHERE account_id=$1", [member.id]);
  assert.equal((await query("SELECT has_function_privilege('public','uss.ensure_member_role(uuid)','EXECUTE') AS p"))[0].p, false);
});
