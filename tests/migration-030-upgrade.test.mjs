// AUDIT-01 rollout: 030 on a database that has only 001-009 applied (the current production branch state),
// applying 010-030 in order. /join accounts keep their consent; legacy rows without it are asked again.
import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";

test("010-030 apply in order over 001-009 data; privacy completion matches existing consent", async () => {
  const pg = new PGlite({ extensions: { citext, pgcrypto } });
  const query = async (text, params = []) => (await pg.query(text, params)).rows;
  const runner = { query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) };
  try {
    const all = await loadMigrations(new URL("../database/migrations/", import.meta.url));
    assert.ok(all.some(m => m.version === "030"), "030 is in the migration set");
    await migrate(runner, all.filter(m => m.version <= "009"));
    const joined = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES('join','join@example.test','active',now()) RETURNING id"))[0].id;
    const legacy = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES('legacy','legacy@example.test','active',now()) RETURNING id"))[0].id;
    await query("INSERT INTO uss.member_profiles(account_id,full_name,phone,emergency_contact_name,emergency_contact_phone,privacy_consent_at) VALUES($1,'Join Runner','+12025550100','Contact','+12025550101',now()),($2,'Legacy Runner','+12025550100','Contact','+12025550101',NULL)", [joined, legacy]);
    await migrate(runner, all);
    assert.equal((await query("SELECT count(*)::int n FROM uss_migrations.schema_migrations"))[0].n, all.length);
    const missing = async id => (await query("SELECT uss.member_profile_missing($1) m", [id]))[0].m;
    assert.deepEqual(await missing(joined), ["avatar"], "a /join account only still needs its photo (020)");
    assert.deepEqual(await missing(legacy), ["avatar", "privacyConsent"]);
    const [fn] = await query("SELECT p.provolatile, p.proconfig, pg_get_function_result(p.oid) result, pg_get_function_identity_arguments(p.oid) args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='uss' AND p.proname='member_profile_missing'");
    assert.deepEqual(fn, { provolatile: "s", proconfig: ["search_path=pg_catalog, uss"], result: "text[]", args: "target uuid" });
    assert.equal((await query("SELECT uss.member_privacy_acknowledged($1) ok", [joined]))[0].ok, true);
    // Re-running is a no-op (ledger checksum unchanged).
    await migrate(runner, all);
  } finally { await pg.close(); }
});
