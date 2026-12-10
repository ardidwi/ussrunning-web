// Migration 032: the story content types the Stories editor needs. PGlite only; no network.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loader } from "./frontend-loader.mjs";
import { loadMigrations, migrate } from "../scripts/database/migrations.mjs";
import * as envValidators from "../lib/system-health/env-validators.mjs";
import * as runtimePrivileges from "../lib/system-health/runtime-privileges.mjs";

const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));
const EXPECTED = [["announcement", "Announcement"], ["event-recap", "Event Recap"], ["news", "News"], ["race-report", "Race Report"], ["story", "Story"]];
const open = [];
function database() {
  const pg = new PGlite({ extensions: { citext, pgcrypto } });
  open.push(pg);
  const query = async (text, params = []) => (await pg.query(text, params)).rows;
  const transaction = statements => pg.transaction(async db => {
    const results = [];
    for (const s of statements) results.push((await db.query(s.text, s.params)).rows);
    return results;
  });
  return { pg, query, transaction, adapter: { query, transaction } };
}
after(async () => { for (const pg of open) await pg.close(); });
const types = q => q("SELECT code,name,is_active FROM uss.story_content_types ORDER BY code");

test("fresh database: the five types are seeded active, and re-running adds nothing", async () => {
  const db = database();
  await migrate(db.adapter, migrations);
  assert.deepEqual((await types(db.query)).map(t => [t.code, t.name]), EXPECTED);
  assert.ok((await types(db.query)).every(t => t.is_active));
  assert.deepEqual((await migrate(db.adapter, migrations)).executed, []);
  assert.equal((await types(db.query)).length, 5);
});

test("upgrade from 031: existing rows are kept exactly as the operator left them (ON CONFLICT DO NOTHING)", async () => {
  const db = database();
  await migrate(db.adapter, migrations.filter(m => m.version < "032"));
  await db.query("INSERT INTO uss.story_content_types(code,name,is_active) VALUES('news','Club News',false),('editorial','Editorial',true)");
  const result = await migrate(db.adapter, migrations.filter(m => m.version <= "032"));
  assert.deepEqual(result.executed, ["032_story_content_types_seed.sql"]);
  const rows = Object.fromEntries((await types(db.query)).map(t => [t.code, [t.name, t.is_active]]));
  assert.deepEqual(rows.news, ["Club News", false], "an existing row is not renamed or re-activated");
  assert.deepEqual(rows.editorial, ["Editorial", true], "unrelated rows are untouched");
  for (const code of ["story", "race-report", "event-recap", "announcement"]) assert.equal(rows[code][1], true, code);
});

test("Admin > Stories: the editor lists the seeded types and a draft can be created with one", async () => {
  const db = database();
  await migrate(db.adapter, migrations);
  let current = null;
  const sql = { query: (text, params = []) => ({ text, params }), transaction: db.transaction };
  const actions = loader({ "@/lib/db": { query: db.query, getSql: () => sql }, "./account-provisioning": { getCurrentAccount: async () => current } })("lib/stories/story-actions.ts");
  const [a] = await db.query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING *", [randomUUID(), randomUUID() + "@fixture.invalid"]);
  await db.query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='admin'", [a.id]);
  current = { id: a.id, status: "active", emailVerifiedAt: a.email_verified_at };

  const refs = await actions.getStoryReferenceData();
  assert.equal(refs.ok, true, JSON.stringify(refs));
  assert.deepEqual(refs.data.contentTypes.map(t => [t.code, t.name]), EXPECTED);

  const created = await actions.createStory({ title: "Seed check " + randomUUID(), body: ["First draft."], contentType: "race-report", visibility: "private" });
  assert.equal(created.ok, true, JSON.stringify(created));
  const [row] = await db.query("SELECT status,content_type FROM uss.stories WHERE id=$1", [created.data.id]);
  assert.deepEqual(row, { status: "draft", content_type: "race-report" });
});

test("System Health: 032 is detected through the seeded race-report type", async () => {
  const db = database();
  await migrate(db.adapter, migrations);
  const platform = loader({ "../env-validators.mjs": envValidators, "../runtime-privileges.mjs": runtimePrivileges })("lib/system-health/checks/platform.ts");
  const run = () => platform.migrationsCheck.run({ read: db.query });
  assert.equal((await run()).state, "ok");
  await db.query("DELETE FROM uss.story_content_types WHERE code='race-report'");
  const missing = await run();
  assert.equal(missing.state, "failing");
  assert.match(missing.summary, /applied through 031; repository expects \d{3}\./);
});
