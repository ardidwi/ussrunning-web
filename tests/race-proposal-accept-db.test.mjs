// R1B: accepting a member proposal into the catalog against the real 039 schema (PGlite). One statement creates or
// reuses series/edition/category, copies the proposal's links as unreviewed sources, links the proposer's entry,
// marks the proposal accepted and audits it. D02: no official link, no accept. Synthetic accounts only.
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
after(async () => pg.close());
const repo = loader({ "@/lib/db": { query } })("lib/races/race-repository.ts");

const account = async (roles = ["member"], status = "active") => {
  const a = await one(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,now()) RETURNING id`, [randomUUID(), randomUUID() + "@example.test", status]);
  for (const r of roles) await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2", [a.id, r]);
  return a.id;
};
const site = (slug) => ({ kind: "website", original: `https://${slug}.example.test`, normalized: `https://${slug}.example.test` });
const propose = async (actor, over = {}) => (await repo.insertProposal(actor, {
  raceName: "Sungai Uji Fun Run", startDate: "2027-08-15", city: "Bogor", categoryLabel: "10K", discipline: "road", distanceM: "10000.00",
  entryState: "registered", targetKind: "duration", targetSeconds: 3300, supportInterest: true, sources: [site("sungai-uji")], ...over,
})).id;
const version = async (id) => (await one("SELECT version FROM uss.race_proposals WHERE id=$1", [id])).version;

let fx;
before(async () => {
  await migrate({ query, transaction: (s) => pg.transaction(async (tx) => { for (const q of s) await tx.query(q.text, q.params); }) }, await loadMigrations(new URL("../database/migrations/", import.meta.url)));
  fx = { member: await account(), other: await account(), admin: await account(["member", "admin"]), crew: await account(["member", "event_crew"]) };
});

test("accept creates a draft edition, category and unreviewed source, links the proposer's entry, and audits it", async () => {
  const id = await propose(fx.member);
  const denied = await repo.acceptPendingProposal(fx.crew, id, 1, "2027");
  assert.equal(denied.authorized, false);
  const stale = await repo.acceptPendingProposal(fx.admin, id, 7, "2027");
  assert.deepEqual({ found: stale.found, hasSource: stale.hasSource, version: stale.version, editionId: stale.editionId }, { found: true, hasSource: true, version: null, editionId: null });
  assert.equal(await count("SELECT count(*) n FROM uss.race_series WHERE normalized_name='sungai uji fun run'"), 0, "a stale version writes nothing");

  const ok = await repo.acceptPendingProposal(fx.admin, id, 1, "2027");
  assert.equal(ok.version, 2);
  assert.equal(ok.createdEdition, true);
  assert.equal(ok.createdCategory, true);
  assert.ok(ok.entryId);
  assert.deepEqual(await one(`SELECT s.canonical_name n, ed.edition_label l, to_char(ed.local_start_date,'YYYY-MM-DD') d, ed.city, ed.status
    FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id WHERE ed.id=$1`, [ok.editionId]),
    { n: "Sungai Uji Fun Run", l: "2027", d: "2027-08-15", city: "Bogor", status: "draft" });
  assert.deepEqual(await one("SELECT category_label, discipline, distance_m::text m FROM uss.race_categories WHERE id=$1", [ok.categoryId]), { category_label: "10K", discipline: "road", m: "10000.00" });
  assert.deepEqual(await query("SELECT kind, normalized_url u, review_state FROM uss.race_sources WHERE edition_id=$1", [ok.editionId]),
    [{ kind: "website", u: "https://sungai-uji.example.test", review_state: "unreviewed" }]);
  assert.deepEqual(await one("SELECT account_id, state, target_kind, target_seconds, support_interest, proposal_id FROM uss.race_entries WHERE id=$1", [ok.entryId]),
    { account_id: fx.member, state: "registered", target_kind: "duration", target_seconds: 3300, support_interest: true, proposal_id: id });
  assert.equal(await count("SELECT count(*) n FROM uss.race_target_revisions WHERE entry_id=$1", [ok.entryId]), 1);
  assert.deepEqual(await one("SELECT state, mapped_category_id, reviewed_by, review_reason FROM uss.race_proposals WHERE id=$1", [id]),
    { state: "accepted", mapped_category_id: ok.categoryId, reviewed_by: fx.admin, review_reason: null });
  const audit = await one("SELECT change_summary c FROM uss.audit_logs WHERE action='race.proposal_accepted' AND entity_id=$1", [id]);
  assert.deepEqual(audit.c, { version: 2, editionId: ok.editionId, categoryId: ok.categoryId, createdEdition: true, createdCategory: true, entryCreated: true, sourcesCopied: 1 });

  const mine = await repo.readOwnRaces(fx.member);
  assert.deepEqual(mine.entries.map((e) => [e.raceName, e.state, e.editionStatus]), [["Sungai Uji Fun Run", "registered", "draft"]]);
  assert.deepEqual(mine.proposals, [], "an accepted proposal leaves the member's waiting list");
  const again = await repo.acceptPendingProposal(fx.admin, id, 2, "2027");
  assert.equal(again.found, false, "accept is one-shot");
  const pub = await repo.publishDraftEdition(fx.admin, ok.editionId, 1);
  assert.equal(pub.version, 2, "the accepted draft has date, category and official link, so it can be published");
});

test("a second proposal for the same race reuses the edition and category; an existing active entry is kept", async () => {
  const id = await propose(fx.other, { sources: [site("sungai-uji-2")], entryState: "planning", targetKind: "finish_only", targetSeconds: null, supportInterest: false });
  const ok = await repo.acceptPendingProposal(fx.admin, id, await version(id), "2027");
  assert.deepEqual({ createdEdition: ok.createdEdition, createdCategory: ok.createdCategory }, { createdEdition: false, createdCategory: false });
  assert.equal(await count("SELECT count(*) n FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id WHERE s.normalized_name='sungai uji fun run'"), 1);
  assert.equal(await count("SELECT count(*) n FROM uss.race_sources WHERE edition_id=$1", [ok.editionId]), 2, "the new link is added, the old one kept");
  assert.equal((await one("SELECT state FROM uss.race_entries WHERE id=$1", [ok.entryId])).state, "planning");

  const dup = await propose(fx.member, { categoryLabel: "21K", distanceM: "21097.50", sources: [site("sungai-uji-3")] });
  const kept = await repo.acceptPendingProposal(fx.admin, dup, await version(dup), "2027");
  assert.equal(kept.version, 2, "accepted");
  assert.equal(kept.createdCategory, true);
  assert.equal(kept.entryId, null, "the member already has an active entry for this edition (D04): no second entry");
  assert.equal(await count("SELECT count(*) n FROM uss.race_entries WHERE account_id=$1 AND state<>'withdrawn'", [fx.member]), 1);
});

test("D02: a proposal with no usable official link is not accepted and nothing is written; reject keeps the reason", async () => {
  const id = await propose(fx.other, { raceName: "Tanpa Tautan Run", sources: [site("tanpa-tautan")] });
  await query("UPDATE uss.race_sources SET review_state='rejected', reviewed_by=$2, reviewed_at=now() WHERE proposal_id=$1", [id, fx.admin]);
  const before = await count("SELECT count(*) n FROM uss.race_editions");
  const blocked = await repo.acceptPendingProposal(fx.admin, id, await version(id), "2027");
  assert.deepEqual({ found: blocked.found, hasSource: blocked.hasSource, version: blocked.version, entryId: blocked.entryId }, { found: true, hasSource: false, version: null, entryId: null });
  assert.equal(await count("SELECT count(*) n FROM uss.race_editions"), before);
  assert.equal(await count("SELECT count(*) n FROM uss.race_series WHERE normalized_name='tanpa tautan run'"), 0);
  assert.equal((await one("SELECT state FROM uss.race_proposals WHERE id=$1", [id])).state, "pending");
  const rej = await repo.rejectPendingProposal(fx.admin, id, await version(id), "Please send the official race link");
  assert.equal(rej.version, 2);
  const mine = await repo.readOwnRaces(fx.other);
  assert.deepEqual(mine.proposals.map((p) => [p.raceName, p.state, p.reviewReason]), [["Tanpa Tautan Run", "rejected", "Please send the official race link"]]);
});

test("an archived or cancelled edition with the same label is refused instead of reopened", async () => {
  const id = await propose(fx.other, { raceName: "Arsip Run", sources: [site("arsip")] });
  const s = await one("INSERT INTO uss.race_series(canonical_name,normalized_name) VALUES('Arsip Run','arsip run') RETURNING id");
  await query("INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,status) VALUES($1,'2027','2027-05-02','cancelled')", [s.id]);
  const r = await repo.acceptPendingProposal(fx.admin, id, await version(id), "2027");
  assert.deepEqual({ blocked: r.blocked, version: r.version }, { blocked: "edition_closed", version: null });
  const ok = await repo.acceptPendingProposal(fx.admin, id, await version(id), "2027 (rescheduled)");
  assert.equal(ok.version, 2);
  assert.equal(ok.createdEdition, true);
});
