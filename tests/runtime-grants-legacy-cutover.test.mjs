// F1-01 / F1-02: database/runtime-grants.sql against a database that still has the legacy public.user_profiles table
// (as the original production database does). Proves, under a NON-OWNER role holding exactly the committed template,
// that sign-in for a not-yet-provisioned account provisions it, that the legacy cutover guard still blocks a legacy
// identity, that only the one legacy column is readable, and that the migration ledger is read-only. A negative
// control applies the template without the F1-01 lines and shows first sign-in would fail with 42501. The database has
// default USAGE on schema public revoked from PUBLIC, so the runtime role's access must come from the template itself.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loader } from "./frontend-loader.mjs";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";

Object.assign(process.env, { RESEND_API_KEY: "re_test_not_real", EMAIL_FROM_ADDRESS: "no-reply@example.test", APP_BASE_URL: "http://localhost:3170" });
const RUNTIME = "uss_runtime_legacy", BARE = "uss_runtime_no_legacy";
const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const sql = { query: (text, params = []) => ({ text, params }), transaction: statements => pg.transaction(async tx => {
  const out = []; for (const s of statements) out.push((await tx.query(s.text, s.params)).rows); return out;
}) };
const template = readFileSync("database/runtime-grants.sql", "utf8");
const grantsFor = (role, text = template) => text.replaceAll(':"app_role"', `"${role}"`);
async function as(role, fn) { await pg.exec(`SET ROLE ${role}`); try { return await fn(); } finally { await pg.exec("RESET ROLE"); } }

let session = null;
const fakeAuth = {
  async getSession() { return { data: session ? { user: { id: session.id, email: session.email, name: session.name, emailVerified: false } } : null, error: null }; },
};
const load = loader({
  "@/lib/db": { query, getSql: () => sql },
  "./server": { getAuth: () => fakeAuth, isAuthConfigured: () => true },
  "@/lib/auth/server": { getAuth: () => fakeAuth, isAuthConfigured: () => true },
  react: { cache: fn => fn },
  "next/cache": { revalidatePath() {}, updateTag() {} },
});
const { getCurrentAccount } = load("lib/auth/account-provisioning.ts");
const signIn = (id, email) => { session = { id, email, name: "Synthetic Runner" }; return getCurrentAccount(); };
const LEGACY_PROVIDER_ID = randomUUID();

before(async () => {
  await migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) },
    await loadMigrations(new URL("../database/migrations/", import.meta.url)));
  // Legacy shape (only the columns the guard and this test need), with one pre-cutover identity.
  await pg.exec("CREATE TABLE public.user_profiles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), auth_user_id uuid NOT NULL, email text, full_name text)");
  await query("INSERT INTO public.user_profiles(auth_user_id,email,full_name) VALUES($1,'legacy@example.test','Legacy Runner')", [LEGACY_PROVIDER_ID]);
  // Strictest case: no default USAGE on schema public for every role (Neon or a hardened database may not grant it).
  // The runtime role must then get public USAGE only from the template's explicit F1-01 grant.
  await pg.exec("REVOKE USAGE ON SCHEMA public FROM PUBLIC");
  await pg.exec(`CREATE ROLE ${RUNTIME} NOLOGIN; CREATE ROLE ${BARE} NOLOGIN`);
  await pg.exec(grantsFor(RUNTIME));
  // Negative control: the same template without the F1-01 block (everything after its marker comment).
  await pg.exec(grantsFor(BARE, template.slice(0, template.indexOf("-- F1-01:"))));
});
after(async () => { await pg.close(); });

test("template keeps one statement per line and only the :\"app_role\" variable (psql and the F1 helper agree)", () => {
  const lines = template.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith("--"));
  for (const line of lines) assert.ok(line.trim().endsWith(";"), line);
  assert.equal(/:'app_role'|:app_role\b/.test(template), false);
  assert.ok(template.includes("RESET uss.runtime_grants_role;"));
});

test("F1-01: with default public USAGE revoked, the runtime role's USAGE comes only from the explicit template grant", async () => {
  const [acl] = await query("SELECT nspacl::text AS acl FROM pg_namespace WHERE nspname='public'");
  assert.equal(/(^|[{,])=U/.test(acl.acl), false, "PUBLIC holds no USAGE on schema public: " + acl.acl);
  const [p] = await query(`SELECT has_schema_privilege('${RUNTIME}','public','USAGE') AS runtime, has_schema_privilege('${BARE}','public','USAGE') AS bare`);
  assert.equal(p.runtime, true);
  assert.equal(p.bare, false);
});

test("F1-01: sign-in for a not-yet-provisioned account provisions it under the runtime role", async () => {
  const id = randomUUID();
  const account = await as(RUNTIME, () => signIn(id, "fresh@example.test"));
  assert.ok(account && account.id, "account provisioned");
  const [row] = await query("SELECT a.status, ARRAY(SELECT r.code FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id WHERE ar.account_id=a.id) roles FROM uss.accounts a WHERE a.auth_provider_user_id=$1", [id]);
  assert.equal(row.status, "pending_verification");
  assert.deepEqual(row.roles, ["member"]);
  // Second sign-in is idempotent (existing account short-circuits the legacy check).
  assert.equal((await as(RUNTIME, () => signIn(id, "fresh@example.test"))).id, account.id);
});

test("F1-01: the legacy cutover guard still blocks a pre-cutover identity under the runtime role", async () => {
  await assert.rejects(as(RUNTIME, () => signIn(LEGACY_PROVIDER_ID, "legacy@example.test")), e => e.code === "ACCOUNT_NOT_PROVISIONED");
  assert.equal((await query("SELECT count(*)::int n FROM uss.accounts WHERE auth_provider_user_id=$1", [LEGACY_PROVIDER_ID]))[0].n, 0);
});

test("F1-01: only auth_user_id is readable; the rest of the legacy table stays private and read-only", async () => {
  await as(RUNTIME, async () => {
    assert.equal((await query("SELECT count(*)::int n FROM public.user_profiles WHERE auth_user_id=$1", [LEGACY_PROVIDER_ID]))[0].n, 1);
    await assert.rejects(query("SELECT email FROM public.user_profiles"), e => e.code === "42501");
    await assert.rejects(query("SELECT * FROM public.user_profiles"), e => e.code === "42501");
    await assert.rejects(query("UPDATE public.user_profiles SET auth_user_id=auth_user_id"), e => e.code === "42501");
    await assert.rejects(query("DELETE FROM public.user_profiles"), e => e.code === "42501");
  });
});

test("F1-01 negative control: without the legacy column grant, first sign-in fails with 42501", async () => {
  await assert.rejects(as(BARE, () => signIn(randomUUID(), "bare@example.test")), e => e.code === "42501");
});

test("F1-02: the migration ledger is readable but not writable by the runtime role", async () => {
  await as(RUNTIME, async () => {
    const [ledger] = await query("SELECT count(*)::int n, max(version) latest FROM uss_migrations.schema_migrations");
    assert.ok(ledger.n >= 30);
    assert.equal(ledger.latest, (await loadMigrations(new URL("../database/migrations/", import.meta.url))).at(-1).version);
    await assert.rejects(query("INSERT INTO uss_migrations.schema_migrations(version,filename,checksum) VALUES('999','999_x.sql',repeat('a',64))"), e => e.code === "42501");
    await assert.rejects(query("DELETE FROM uss_migrations.schema_migrations"), e => e.code === "42501");
  });
});

test("fresh databases without the legacy table: the template applies cleanly and grants nothing on public", async () => {
  const fresh = new PGlite({ extensions: { citext, pgcrypto } });
  try {
    const q = async (t, p = []) => (await fresh.query(t, p)).rows;
    await migrate({ query: q, transaction: s => fresh.transaction(async tx => { for (const x of s) await tx.query(x.text, x.params); }) },
      await loadMigrations(new URL("../database/migrations/", import.meta.url)));
    await fresh.exec("CREATE ROLE fresh_runtime NOLOGIN");
    await fresh.exec(grantsFor("fresh_runtime"));
    assert.equal((await q("SELECT to_regclass('public.user_profiles') IS NULL AS absent"))[0].absent, true);
    assert.equal((await q("SELECT current_setting('uss.runtime_grants_role', true) AS v"))[0].v ?? "", "");
  } finally { await fresh.close(); }
});
