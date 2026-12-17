// D09 follow-up: member export and account erasure cover every 039 Race Journey table (PGlite, all migrations).
// Tables: race_entries, race_target_revisions, race_proposals, race_sources (proposal links and catalog links the
// member submitted), member_race_preferences, plus member_profiles.instagram_handle. Catalog races and other members'
// data are untouched. Synthetic accounts only.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";
import { loader } from "./frontend-loader.mjs";

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const one = async (text, params = []) => (await query(text, params))[0];
const count = async (text, params = []) => Number((await one(text, params)).n);
const sql = {
  query: (text, params = []) => ({ text, params }),
  transaction: (statements) => pg.transaction(async (db) => { const out = []; for (const { text, params } of statements) out.push((await db.query(text, params)).rows); return out; }),
};
after(async () => pg.close());
const load = loader({ "@/lib/db": { query, getSql: () => sql } });
const races = load("lib/races/race-repository.ts");
const rights = load("lib/data-rights/data-rights-repository.ts");

const account = async (role = "member") => {
  const a = await one("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING id, email", [randomUUID(), randomUUID() + "@example.test"]);
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, role]);
  return a;
};
const site = (slug) => ({ kind: "website", original: `https://${slug}.example.test/`, normalized: `https://${slug}.example.test/` });

let fx;
before(async () => {
  await migrate({ query, transaction: (s) => pg.transaction(async (tx) => { for (const q of s) await tx.query(q.text, q.params); }) }, await loadMigrations(new URL("../database/migrations/", import.meta.url)));
  const root = await account("super_admin"), admin = await account("admin"), me = await account(), other = await account();
  await query("INSERT INTO uss.member_profiles(account_id,full_name,instagram_handle) VALUES($1,'Synthetic Runner','synthetic.runner')", [me.id]);
  const s = await one("INSERT INTO uss.race_series(canonical_name,normalized_name) VALUES('Uji Data Run','uji data run') RETURNING id");
  const ed = (await one("INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,status) VALUES($1,'2027','2027-09-05','published') RETURNING id", [s.id])).id;
  const cat = (await one("INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m) VALUES($1,'10K','road',10000) RETURNING id", [ed])).id;
  const entry = (await races.insertOwnEntry(me.id, { categoryId: cat, state: "planning", targetKind: "duration", targetSeconds: 3600, supportInterest: true })).id;
  await races.updateOwnEntry(me.id, { id: entry, version: 1, state: "registered", targetKind: "duration", targetSeconds: 3480, supportInterest: true });
  const otherEntry = (await races.insertOwnEntry(other.id, { categoryId: cat, state: "registered", targetKind: "finish_only", targetSeconds: null, supportInterest: false })).id;
  const proposal = (await races.insertProposal(me.id, { raceName: "Usulan Data Run", startDate: "2027-10-10", city: "Depok", categoryLabel: "21K", discipline: "road",
    distanceM: "21097.50", entryState: "planning", targetKind: "finish_only", targetSeconds: null, supportInterest: false, sources: [site("usulan")] })).id;
  const accepted = (await races.insertProposal(me.id, { raceName: "Diterima Data Run", startDate: "2027-11-14", city: "Bekasi", categoryLabel: "5K", discipline: "road",
    distanceM: "5000.00", entryState: "planning", targetKind: "finish_only", targetSeconds: null, supportInterest: false, sources: [site("diterima")] })).id;
  const acc = await races.acceptPendingProposal(admin.id, accepted, 1, "2027");
  assert.equal(acc.version, 2);
  await query("INSERT INTO uss.member_race_preferences(account_id,instagram_state) VALUES($1,'no_account')", [me.id]);
  fx = { root, admin, me, other, ed, entry, otherEntry, proposal, accepted, acceptedEdition: acc.editionId };
});

test("export: own race entries with target history, proposals with links, submitted catalog links and the Instagram choice", async () => {
  const out = await rights.exportOwnData(fx.me.id, ["member"]);
  assert.equal(out.out_code, "OK");
  const r = out.out_data.races;
  assert.equal(r.instagramChoice, "no_account");
  assert.equal(out.out_data.profile.instagramHandle, "synthetic.runner");
  assert.deepEqual(r.entries.map((e) => [e.race, e.state, e.targetSeconds, e.fromProposal, e.targetHistory.map((t) => t.targetSeconds)]),
    [["Uji Data Run", "registered", 3480, false, [3600, 3480]], ["Diterima Data Run", "planning", null, true, [null]]]);
  assert.deepEqual(r.proposals.map((p) => [p.raceName, p.state, p.links.map((l) => l.url)]).sort(),
    [["Diterima Data Run", "accepted", ["https://diterima.example.test/"]], ["Usulan Data Run", "pending", ["https://usulan.example.test/"]]]);
  assert.deepEqual(r.catalogLinksSubmitted.map((l) => [l.race, l.url]), [["Diterima Data Run", "https://diterima.example.test/"]]);
  const json = JSON.stringify(out.out_data);
  for (const leaked of [fx.other.id, fx.otherEntry, fx.admin.id, fx.root.id]) assert.ok(!json.includes(leaked), `export must not include ${leaked}`);
});

test("erasure: every 039 table is cleared for the member; catalog races and other members stay", async () => {
  const [req] = await query("SELECT * FROM uss.request_account_deletion($1,ARRAY['member'],NULL,$2)", [fx.me.id, fx.me.email]);
  assert.equal(req.out_code, "OK");
  const [d] = await query("SELECT * FROM uss.decide_account_deletion($1,ARRAY['super_admin'],$2,'approve',$3,'Member asked to be erased')", [fx.root.id, req.out_data.id, req.out_data.version]);
  assert.equal(d.out_code, "OK");
  const [x] = await query("SELECT * FROM uss.execute_account_deletion($1,$2,$3)", [fx.root.id, req.out_data.id, d.out_data.version]);
  assert.equal(x.out_code, "OK");
  const me = fx.me.id;
  assert.equal(await count("SELECT count(*) n FROM uss.race_entries WHERE account_id=$1", [me]), 0);
  assert.equal(await count("SELECT count(*) n FROM uss.race_target_revisions WHERE actor_account_id=$1", [me]), 0);
  assert.equal(await count("SELECT count(*) n FROM uss.race_proposals WHERE submitted_by=$1", [me]), 0);
  assert.equal(await count("SELECT count(*) n FROM uss.race_sources WHERE submitted_by=$1", [me]), 0);
  assert.equal(await count("SELECT count(*) n FROM uss.race_sources WHERE proposal_id=ANY($1::uuid[])", [[fx.proposal, fx.accepted]]), 0);
  assert.equal(await count("SELECT count(*) n FROM uss.member_race_preferences WHERE account_id=$1", [me]), 0);
  assert.equal(await count("SELECT count(*) n FROM uss.member_profiles WHERE account_id=$1", [me]), 0, "Instagram handle erased with the profile");
  assert.equal(await count("SELECT count(*) n FROM uss.race_sources WHERE edition_id=$1 AND submitted_by IS NULL", [fx.acceptedEdition]), 1, "the catalog keeps the race link, unlinked from the member");
  assert.equal(await count("SELECT count(*) n FROM uss.race_editions WHERE id=ANY($1::uuid[])", [[fx.ed, fx.acceptedEdition]]), 2);
  assert.equal(await count("SELECT count(*) n FROM uss.race_entries WHERE id=$1", [fx.otherEntry]), 1);
  assert.equal(await count("SELECT count(*) n FROM uss.race_target_revisions WHERE entry_id=$1", [fx.otherEntry]), 1);
  const summary = (await one("SELECT erasure_summary s FROM uss.data_deletion_requests WHERE id=$1", [req.out_data.id])).s;
  assert.deepEqual([summary.raceEntriesErased, summary.raceTargetRevisionsErased, summary.raceProposalsErased, summary.raceLinksUnlinked, summary.racePreferencesErased], [2, 3, 2, 1, 1]);
});

test("target history stays append-only outside erasure, even for the database owner", async () => {
  await assert.rejects(query("DELETE FROM uss.race_target_revisions WHERE entry_id=$1", [fx.otherEntry]), /append-only/);
  await assert.rejects(query("UPDATE uss.race_target_revisions SET target_seconds=1 WHERE entry_id=$1", [fx.otherEntry]), /append-only/);
  await assert.rejects(pg.transaction(async (tx) => {
    await tx.query("SELECT set_config('uss.erasure_account',$1,true)", [fx.me.id]);
    await tx.query("DELETE FROM uss.race_target_revisions WHERE entry_id=$1", [fx.otherEntry]);
  }), /append-only/, "the erasure flag only unlocks the erased account's own history");
});
