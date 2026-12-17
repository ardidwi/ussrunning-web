// R1-C "Popular with USS runners": the member-facing ranking uses the Race Hub eligibility predicate, shows aggregate
// counts only, and lists an edition only from 5 active members. Expected numbers are written out by hand from the
// fixture below, never derived from the query under test. PGlite only; separate database from race-journey-db.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";
import { loader } from "./frontend-loader.mjs";

const { POPULAR_EDITIONS_SQL, POPULAR_MIN_MEMBERS, ELIGIBLE_ENTRY_SQL } = loader()("lib/races/popular-sql.ts");
const pg = new PGlite({ extensions: { citext, pgcrypto } });
const query = async (text, params = []) => (await pg.query(text, params)).rows;
const one = async (text, params = []) => (await query(text, params))[0];
after(async () => pg.close());

const account = async (roles = ["member"], status = "active") => {
  const a = await one(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,now()) RETURNING id`, [randomUUID(), randomUUID() + "@example.test", status]);
  for (const r of roles) await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, r]);
  return a.id;
};
const series = (name) => one("INSERT INTO uss.race_series(canonical_name,normalized_name) VALUES($1,lower($1)) RETURNING id", [name]).then((r) => r.id);
const edition = (name, date, status = "published") => series(name).then((s) => one("INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,status,city) VALUES($1,'2027',$2,$3,'Jakarta') RETURNING id", [s, date, status]).then((r) => r.id));
const category = (ed, label, discipline, metres, state = "active") => one("INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m,state) VALUES($1,$2,$3,$4,$5) RETURNING id", [ed, label, discipline, metres, state]).then((r) => r.id);
const entry = (acc, ed, cat, state = "planning") => query(`INSERT INTO uss.race_entries(account_id,edition_id,category_id,state,target_kind,withdrawn_at)
  VALUES($1,$2,$3,$4,'finish_only',CASE WHEN $4='withdrawn' THEN now() END)`, [acc, ed, cat, state]);
const members = async (n) => { const ids = []; for (let i = 0; i < n; i++) ids.push(await account()); return ids; };
const popular = (from, limit = 20, discipline = null) => query(POPULAR_EDITIONS_SQL, [from, limit, discipline]);
const hub = (actor, month, discipline = null) => one("SELECT uss.race_hub_month($1,$2,$3,NULL) AS r", [actor, month, discipline]).then((r) => r.r);

let staff, fx;
before(async () => {
  const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));
  await migrate({ query, transaction: (s) => pg.transaction(async (tx) => { for (const q of s) await tx.query(q.text, q.params); }) }, migrations);
  staff = await account(["member", "admin"]);
  // July 2027. E (road): 6 eligible members (4 registered, 2 planning) plus three that must not count.
  const edE = await edition("Road Race E", "2027-07-11");
  const e10 = await category(edE, "10K", "road", 10000), eOld = await category(edE, "5K", "road", 5000, "archived");
  const eMembers = await members(6);
  for (const [i, m] of eMembers.entries()) await entry(m, edE, e10, i < 4 ? "registered" : "planning");
  await entry(await account(), edE, e10, "withdrawn");
  await entry(await account(["member"], "suspended"), edE, e10, "registered");
  await entry(await account(), edE, eOld, "registered");
  // F (trail): exactly 5, across two categories. G (road): 4, below the threshold.
  const edF = await edition("Trail Race F", "2027-07-25");
  const f25 = await category(edF, "25K", "trail", 25000), f50 = await category(edF, "50K", "trail", 50000);
  for (const [i, m] of (await members(5)).entries()) await entry(m, edF, i < 3 ? f25 : f50, "registered");
  const edG = await edition("Road Race G", "2027-07-18");
  const g21 = await category(edG, "Half Marathon", "road", 21097.5);
  for (const m of await members(4)) await entry(m, edG, g21, "planning");
  // Draft H with 7 entries (never public), past I with 8 (before the from date).
  const edH = await edition("Draft Race H", "2027-07-04", "draft");
  const h10 = await category(edH, "10K", "road", 10000);
  for (const m of await members(7)) await entry(m, edH, h10, "registered");
  const edI = await edition("Past Race I", "2027-06-27");
  const i10 = await category(edI, "10K", "road", 10000);
  for (const m of await members(8)) await entry(m, edI, i10, "registered");
  fx = { edE, edF, edG, edH, edI };
});

test("popular: only published, upcoming editions with 5+ active members, ranked by members", async () => {
  assert.equal(POPULAR_MIN_MEMBERS, 5);
  const rows = await popular("2027-07-01");
  assert.deepEqual(rows.map((r) => [r.raceName, r.members]), [["Road Race E", 6], ["Trail Race F", 5]]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["city", "editionId", "editionLabel", "localStartDate", "members", "raceName"]);
  assert.equal(rows[0].localStartDate, "2027-07-11");
});

test("popular: the past edition appears only when the from date includes it", async () => {
  const rows = await popular("2027-06-01");
  assert.deepEqual(rows.map((r) => [r.raceName, r.members]), [["Past Race I", 8], ["Road Race E", 6], ["Trail Race F", 5]]);
});

test("popular: discipline filter, row limit, and an empty result is a real empty list", async () => {
  assert.deepEqual((await popular("2027-07-01", 20, "trail")).map((r) => r.raceName), ["Trail Race F"]);
  assert.deepEqual((await popular("2027-07-01", 1)).map((r) => r.raceName), ["Road Race E"]);
  assert.deepEqual(await popular("2027-08-01"), []);
});

test("popular counts equal Race Hub unique runners for the same predicate (section 11 parity)", async () => {
  const road = await hub(staff, "2027-07-01", "road"), trail = await hub(staff, "2027-07-01", "trail");
  // Road July = E (6) + G (4, below threshold but still in the Hub cohort). Trail July = F (5).
  assert.equal(road.uniqueRunners, 10);
  assert.equal(trail.uniqueRunners, 5);
  const [e] = await popular("2027-07-01", 20, "road"), [f] = await popular("2027-07-01", 20, "trail");
  assert.equal(e.members + 4, road.uniqueRunners);
  assert.equal(f.members, trail.uniqueRunners);
  // The shared predicate string is the one race_hub_month uses.
  const fn = (await one("SELECT pg_get_functiondef('uss.race_hub_month(uuid,date,text,text)'::regprocedure) AS d")).d;
  assert.ok(fn.replace(/\s+/g, " ").includes(ELIGIBLE_ENTRY_SQL));
});

test("popular never returns names, emails or account ids", async () => {
  const text = JSON.stringify(await popular("2027-06-01"));
  assert.doesNotMatch(text, /@example\.test|accountId|account_id|email|display/i);
});


test("staff catalog returns the filtered total before paging and keeps same-distance categories distinct", async () => {
  const retired = await edition("Archive fixture", null, "archived");
  // A published edition always has a date (039 CHECK); undated rows are drafts, postponed, cancelled or archived.
  const undated = await edition("Undated fixture", null, "draft");
  await category(undated, "17K Fajar", "trail", 17000);
  await category(undated, "17K Senja", "trail", 17000);
  await edition("Postponed fixture", null, "postponed");
  await edition("Cancelled fixture", "2028-02-02", "cancelled");
  const repo = loader({ "@/lib/db": { query } })("lib/races/race-repository.ts");
  const filters = { q: "", discipline: null, status: "published", from: null, to: null, sort: "date-asc" };
  const first = await repo.readStaffCatalog(staff, filters, 1, 2);
  const last = await repo.readStaffCatalog(staff, filters, 999, 2);
  assert.deepEqual([first.total, first.page, first.pages], [4, 1, 2]);
  assert.deepEqual([last.total, last.page, last.pages], [4, 2, 2]);
  assert.ok(first.items.concat(last.items).every((e) => e.status === "published" && e.startDate));
  const drafts = await repo.readStaffCatalog(staff, { ...filters, status: "draft" }, 1, 20);
  const undatedRow = drafts.items.find((e) => e.editionId === undated);
  assert.equal(undatedRow.startDate, null);
  assert.equal(drafts.items.at(-1).startDate, null, "undated editions sort after dated ones");
  assert.deepEqual(undatedRow.categories.map((c) => c.label), ["17K Fajar", "17K Senja"]);
  assert.equal(undatedRow.activeMembers, 0);

  const range = await repo.readStaffCatalog(staff, { ...filters, q: "jakarta", from: "2027-07-01", to: "2027-07-31", sort: "date-desc" }, 1, 20);
  assert.deepEqual(range.items.map((e) => [e.editionId, e.activeMembers]), [[fx.edF, 5], [fx.edG, 4], [fx.edE, 6]]);
  assert.equal((await repo.readStaffCatalog(staff, { ...filters, q: "%" }, 1, 20)).total, 0);
  const all = await repo.readStaffCatalog(staff, { ...filters, status: "all" }, 1, 20);
  assert.deepEqual(new Set(all.items.map((e) => e.status)), new Set(["published", "draft", "archived", "cancelled", "postponed"]));
  assert.equal((await repo.readStaffCatalogEdition(staff, retired)).edition.status, "archived");

  const member = await account();
  const crew = await account(["member", "event_crew"]);
  for (const actor of [member, crew]) {
    assert.deepEqual(await repo.readStaffCatalog(actor, { ...filters, status: "all" }, 1, 20), { authorized: false, total: 0, page: 1, pages: 1, items: [] });
    assert.deepEqual(await repo.readStaffCatalogEdition(actor, fx.edH), { authorized: false, edition: null });
  }
  assert.deepEqual((await repo.searchCatalog(member, "Draft Race H", null, 20)).items, []);
  assert.doesNotMatch(JSON.stringify(all.items), /@example\.test|accountId|account_id|email|display/i);
});

test("Member activity totals count distinct runners across editions and stay stable across pages", async () => {
  const edA = await edition("Fixture Race A", "2028-04-10"), edB = await edition("Fixture Race B", "2028-04-18");
  const noEntries = await edition("Fixture without entries", "2028-04-21");
  const a = await category(edA, "10K", "road", 10000), b = await category(edB, "17K", "trail", 17000);
  await category(noEntries, "5K", "road", 5000);
  const [oneRunner, second, third, withdrawn] = await members(4);
  await entry(oneRunner, edA, a, "registered");
  await entry(second, edA, a, "registered");
  await entry(third, edA, a, "planning");
  await entry(oneRunner, edB, b, "registered");
  await entry(withdrawn, edB, b, "withdrawn");
  const repo = loader({ "@/lib/db": { query } })("lib/races/race-repository.ts");
  const summary = () => repo.readHubMonth(staff, "2028-04-01", null, null);
  const result = (s) => [s.editions, s.uniqueRunners, s.entries, s.registered];
  assert.deepEqual(result(await summary()), [2, 3, 4, 3]);
  const pageOne = await repo.readHubEditions(staff, "2028-04-01", null, null, 1, 1);
  const pageTwo = await repo.readHubEditions(staff, "2028-04-01", null, null, 2, 1);
  assert.deepEqual([pageOne.pages, pageTwo.page], [2, 2]);
  assert.deepEqual(pageOne.items.map((e) => [e.editionId, e.registered, e.planning]), [[edA, 2, 1]]);
  assert.deepEqual(pageTwo.items.map((e) => [e.editionId, e.registered, e.planning]), [[edB, 1, 0]]);
  assert.deepEqual(result(await summary()), [2, 3, 4, 3]);
  const plannedTrail = await repo.readHubEditions(staff, "2028-04-01", "trail", "planning", 1, 1);
  assert.deepEqual(plannedTrail.items, []);
  assert.ok((await repo.readStaffCatalogEdition(staff, noEntries)).edition);
});

test("popular: mixed-discipline editions keep one thresholded total across filters", async () => {
  const mixed = await edition("Mixed Discipline Race", "2027-05-16");
  const road = await category(mixed, "10K Road", "road", 10000);
  const trail = await category(mixed, "17K Trail", "trail", 17000);

  for (const [i, member] of (await members(7)).entries()) {
    await entry(member, mixed, i < 5 ? road : trail, "registered");
  }

  for (const discipline of [null, "road", "trail"]) {
    const rows = await popular("2027-05-01", 20, discipline);
    const editionResult = rows.find((row) => row.editionId === mixed);
    assert.equal(editionResult?.members, 7, `${discipline ?? "all disciplines"} must show the edition-wide total`);
  }
});
