// R1A/R1B repository writes against the real 039 schema (PGlite): member entries (add, duplicate, edit with target
// revisions, withdraw, re-add), proposals (limit, staff reject) and the admin CSV import (drafts only, skip existing,
// explicit publish/archive with version checks). Synthetic accounts only. Expected values are written out by hand.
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
after(async () => pg.close());
const repo = loader({ "@/lib/db": { query } })("lib/races/race-repository.ts");

const account = async (roles = ["member"], status = "active") => {
  const a = await one(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,now()) RETURNING id`, [randomUUID(), randomUUID() + "@example.test", status]);
  for (const r of roles) await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, r]);
  return a.id;
};
const edition = async (name, date, status = "published") => {
  const s = await one("INSERT INTO uss.race_series(canonical_name,normalized_name) VALUES($1,lower($1)) RETURNING id", [name]);
  return (await one("INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,status,city) VALUES($1,'2027',$2,$3,'Jakarta') RETURNING id", [s.id, date, status])).id;
};
const category = async (ed, label, metres) => (await one("INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m) VALUES($1,$2,'road',$3) RETURNING id", [ed, label, metres])).id;
const revisions = async (entry) => Number((await one("SELECT count(*) n FROM uss.race_target_revisions WHERE entry_id=$1", [entry])).n);
const add = (actor, categoryId, over = {}) => repo.insertOwnEntry(actor, { categoryId, state: "planning", targetKind: "duration", targetSeconds: 3600, supportInterest: false, ...over });

let fx;
before(async () => {
  await migrate({ query, transaction: (s) => pg.transaction(async (tx) => { for (const q of s) await tx.query(q.text, q.params); }) }, await loadMigrations(new URL("../database/migrations/", import.meta.url)));
  const ed = await edition("Jakarta Test Run", "2027-09-12");
  fx = {
    ed, c10: await category(ed, "10K", 10000), c21: await category(ed, "Half Marathon", 21097.5),
    draftCat: await category(await edition("Hidden Draft Run", "2027-10-03", "draft"), "10K", 10000),
    member: await account(), other: await account(), suspended: await account(["member"], "suspended"),
    admin: await account(["member", "admin"]), crew: await account(["member", "event_crew"]),
  };
});

test("member adds a race once; a second category of the same edition is refused; drafts are not addable", async () => {
  const first = await add(fx.member, fx.c10);
  assert.equal(first.authorized, true);
  assert.equal(first.found, true);
  assert.ok(first.id);
  assert.equal(await revisions(first.id), 1);
  fx.entry = first.id;
  const again = await add(fx.member, fx.c10);
  assert.equal(again.id, null, "same category while active is not a second entry");
  await assert.rejects(() => add(fx.member, fx.c21), (e) => repo.isUniqueViolation(e), "one active entry per edition");
  const draft = await add(fx.member, fx.draftCat);
  assert.equal(draft.found, false);
  assert.equal(draft.id, null);
  const blocked = await add(fx.suspended, fx.c10);
  assert.equal(blocked.authorized, false);
  assert.equal(blocked.id, null);
});

test("edits need the current version, add a target revision only when the target changes, and stay owner-only", async () => {
  const base = { id: fx.entry, state: "registered", targetKind: "duration", targetSeconds: 3600, supportInterest: true };
  const stale = await repo.updateOwnEntry(fx.member, { ...base, version: 99 });
  assert.equal(stale.found, true);
  assert.equal(stale.version, null);
  const sameTarget = await repo.updateOwnEntry(fx.member, { ...base, version: 1 });
  assert.equal(sameTarget.version, 2);
  assert.equal(await revisions(fx.entry), 1);
  const newTarget = await repo.updateOwnEntry(fx.member, { ...base, version: 2, targetSeconds: 3300 });
  assert.equal(newTarget.version, 3);
  assert.equal(await revisions(fx.entry), 2);
  const foreign = await repo.updateOwnEntry(fx.other, { ...base, version: 3 });
  assert.equal(foreign.found, false);
  const row = await one("SELECT state, target_seconds, support_interest FROM uss.race_entries WHERE id=$1", [fx.entry]);
  assert.deepEqual(row, { state: "registered", target_seconds: 3300, support_interest: true });
});

test("withdraw keeps history; adding the race again reactivates the same entry", async () => {
  assert.equal((await repo.withdrawOwnEntry(fx.other, fx.entry, 3)).found, false);
  const out = await repo.withdrawOwnEntry(fx.member, fx.entry, 3);
  assert.equal(out.version, 4);
  const w = await one("SELECT state, withdrawn_at IS NOT NULL w FROM uss.race_entries WHERE id=$1", [fx.entry]);
  assert.deepEqual(w, { state: "withdrawn", w: true });
  assert.equal((await repo.updateOwnEntry(fx.member, { id: fx.entry, version: 4, state: "planning", targetKind: "finish_only", targetSeconds: null, supportInterest: false })).version, null, "withdrawn entries are not edited");
  const back = await add(fx.member, fx.c10, { targetKind: "finish_only", targetSeconds: null });
  assert.equal(back.id, fx.entry);
  const r = await one("SELECT state, withdrawn_at, target_kind FROM uss.race_entries WHERE id=$1", [fx.entry]);
  assert.deepEqual(r, { state: "planning", withdrawn_at: null, target_kind: "finish_only" });
  assert.equal(await revisions(fx.entry), 3);
});

test("proposals: at most 5 pending per member; only catalog staff can reject, with a reason", async () => {
  const p = (n) => repo.insertProposal(fx.other, { raceName: `Proposed Run ${n}`, startDate: "2027-11-01", city: "Bogor", categoryLabel: "10K", discipline: "road", distanceM: "10000", entryState: "planning", targetKind: "finish_only", targetSeconds: null, supportInterest: false, sources: [{ kind: "website", original: "https://example.test/run", normalized: "https://example.test/run" }] });
  const ids = [];
  for (let i = 1; i <= 5; i++) ids.push((await p(i)).id);
  assert.equal(ids.filter(Boolean).length, 5);
  const sixth = await p(6);
  assert.equal(sixth.limited, true);
  assert.equal(sixth.id, null);
  assert.equal(Number((await one("SELECT count(*) n FROM uss.race_sources WHERE proposal_id = ANY($1::uuid[])", [ids])).n), 5);
  const crew = await repo.rejectPendingProposal(fx.crew, ids[0], 1, "Duplicate");
  assert.equal(crew.authorized, false);
  assert.equal((await one("SELECT state FROM uss.race_proposals WHERE id=$1", [ids[0]])).state, "pending");
  const ok = await repo.rejectPendingProposal(fx.admin, ids[0], 1, "Already in the catalog");
  assert.equal(ok.version, 2);
  assert.deepEqual(await one("SELECT state, review_reason FROM uss.race_proposals WHERE id=$1", [ids[0]]), { state: "rejected", review_reason: "Already in the catalog" });
});

const row = (line, race, label, start, extra = {}) => ({
  line, race, name: race.toLowerCase(), label, start_date: start, end_date: null, city: "Bandung",
  categories: [{ label: "10K", discipline: "road", distance_m: 10000 }, { label: "21K", discipline: "road", distance_m: 21097.5 }],
  source_kind: "website", source_original: `https://example.test/${line}`, source_normalized: `https://example.test/${line}`,
  found_in: "Sheet tab Sep", sheet_status: "Open", ...extra,
});

test("CSV import: staff only, all rows land as drafts with unreviewed links and audit provenance; existing editions are skipped", async () => {
  const rows = [
    row(2, "Bandung Night Run", "2027", "2027-09-26"),
    row(3, "Jakarta Test Run", "2028", "2028-09-10", { source_kind: "instagram", source_original: "https://www.instagram.com/jakartatestrun/", source_normalized: "https://www.instagram.com/jakartatestrun/" }),
    row(4, "Jakarta Test Run", "2027", "2027-09-12"),
    row(5, "Undated Trail Run", "2027", null, { categories: [{ label: "25K", discipline: "trail", distance_m: 25000 }], source_kind: null, source_original: null, source_normalized: null }),
  ];
  const before = Number((await one("SELECT count(*) n FROM uss.race_editions")).n);
  for (const actor of [fx.crew, fx.member]) {
    const denied = await repo.insertCatalogImport(actor, rows);
    assert.equal(denied.authorized, false);
    assert.equal(denied.editions, 0);
  }
  assert.equal(Number((await one("SELECT count(*) n FROM uss.race_editions")).n), before);
  const out = await repo.insertCatalogImport(fx.admin, rows);
  assert.deepEqual({ ...out }, { authorized: true, editions: 3, categories: 5, sources: 2, skipped: 1 });
  const eds = await query(`SELECT s.canonical_name n, ed.edition_label l, ed.status FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id
    WHERE ed.created_by=$1 ORDER BY n, l`, [fx.admin]);
  assert.deepEqual(eds, [
    { n: "Bandung Night Run", l: "2027", status: "draft" },
    { n: "Jakarta Test Run", l: "2028", status: "draft" },
    { n: "Undated Trail Run", l: "2027", status: "draft" },
  ]);
  assert.equal(Number((await one("SELECT count(DISTINCT id) n FROM uss.race_series WHERE normalized_name='jakarta test run'")).n), 1, "new edition reuses the existing series");
  assert.deepEqual((await query("SELECT DISTINCT review_state FROM uss.race_sources WHERE submitted_by=$1", [fx.admin])).map((r) => r.review_state), ["unreviewed"]);
  const audit = await query("SELECT change_summary c FROM uss.audit_logs WHERE action='race.catalog_imported' AND actor_account_id=$1 ORDER BY (change_summary->>'line')::int", [fx.admin]);
  assert.deepEqual(audit.map((a) => a.c), [
    { line: 2, foundIn: "Sheet tab Sep", sheetStatus: "Open", status: "draft" },
    { line: 3, foundIn: "Sheet tab Sep", sheetStatus: "Open", status: "draft" },
    { line: 5, foundIn: "Sheet tab Sep", sheetStatus: "Open", status: "draft" },
  ]);
  const again = await repo.insertCatalogImport(fx.admin, rows);
  assert.deepEqual({ ...again }, { authorized: true, editions: 0, categories: 0, sources: 0, skipped: 4 }, "re-importing the same sheet adds nothing");
});

test("publish is explicit, versioned and needs a date; members see a race only after publish; archive discards a draft", async () => {
  const find = async (name) => one(`SELECT ed.id, ed.version FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id WHERE s.canonical_name=$1 AND ed.status='draft'`, [name]);
  const bandung = await find("Bandung Night Run"), undated = await find("Undated Trail Run");
  const search = async () => (await repo.searchCatalog(fx.member, "bandung", null, 20)).items.map((i) => i.raceName);
  assert.deepEqual(await search(), []);
  assert.equal((await repo.publishDraftEdition(fx.crew, bandung.id, bandung.version)).authorized, false);
  assert.equal((await repo.publishDraftEdition(fx.admin, bandung.id, bandung.version + 5)).version, null);
  const pub = await repo.publishDraftEdition(fx.admin, bandung.id, bandung.version);
  assert.equal(pub.version, bandung.version + 1);
  assert.deepEqual(await search(), ["Bandung Night Run"]);
  const noDate = await repo.publishDraftEdition(fx.admin, undated.id, undated.version);
  assert.deepEqual({ found: noDate.found, hasDate: noDate.hasDate, hasCategory: noDate.hasCategory, hasSource: noDate.hasSource, version: noDate.version },
    { found: true, hasDate: false, hasCategory: true, hasSource: false, version: null });
  const gone = await repo.archiveDraftEdition(fx.admin, undated.id, undated.version);
  assert.equal(gone.version, undated.version + 1);
  assert.equal((await one("SELECT status FROM uss.race_editions WHERE id=$1", [undated.id])).status, "archived");
  assert.deepEqual((await query("SELECT action FROM uss.audit_logs WHERE entity_id = ANY($1::uuid[]) AND action <> 'race.catalog_imported' ORDER BY action", [[bandung.id, undated.id]])).map((r) => r.action), ["race.edition_archived", "race.edition_published"]);
});

test("D02: publish needs an official link; a rejected link does not count; the server re-checks whatever the UI shows", async () => {
  const out = await repo.insertCatalogImport(fx.admin, [row(6, "Linkless City Run", "2027", "2027-11-07", { source_kind: null, source_original: null, source_normalized: null })]);
  assert.equal(out.editions, 1);
  const ed = await one(`SELECT ed.id, ed.version FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id WHERE s.canonical_name='Linkless City Run'`);
  const blocked = await repo.publishDraftEdition(fx.admin, ed.id, ed.version);
  assert.deepEqual({ hasDate: blocked.hasDate, hasCategory: blocked.hasCategory, hasSource: blocked.hasSource, version: blocked.version },
    { hasDate: true, hasCategory: true, hasSource: false, version: null });
  await query(`INSERT INTO uss.race_sources(edition_id,kind,original_url,normalized_url,review_state,reviewed_by,reviewed_at)
    VALUES($1,'website','https://linkless.example.test','https://linkless.example.test','rejected',$2,now())`, [ed.id, fx.admin]);
  assert.equal((await repo.publishDraftEdition(fx.admin, ed.id, ed.version)).hasSource, false, "a rejected link is not an official source");
  assert.equal((await one("SELECT status FROM uss.race_editions WHERE id=$1", [ed.id])).status, "draft");
  await query("INSERT INTO uss.race_sources(edition_id,kind,original_url,normalized_url) VALUES($1,'instagram','https://www.instagram.com/linklessrun/','https://www.instagram.com/linklessrun/')", [ed.id]);
  const pub = await repo.publishDraftEdition(fx.admin, ed.id, ed.version);
  assert.deepEqual({ hasSource: pub.hasSource, version: pub.version }, { hasSource: true, version: ed.version + 1 });
});
