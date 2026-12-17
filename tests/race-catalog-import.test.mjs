// R1-B catalog import (owner ruling 2026-12-16): pure CSV parsing, field validation that mirrors the migration 039
// CHECKs, official-link normalization (never fetched), and "every row lands as a draft" semantics.
import test from "node:test";
import assert from "node:assert/strict";
import { loader } from "./frontend-loader.mjs";

const load = loader();
const { parseCsv, parseCatalogCsv, parseLocalDate, parseDistances, parseDiscipline, IMPORT_LIMITS } = load("features/race-journey/domain/catalog-import.ts");
const { normalizeOfficialSource } = load("features/race-journey/domain/official-source.ts");

const HEADER = "Race,Start date,End date,City,Discipline,Distances,Status,Official link,Found in";

test("CSV parser handles quotes, doubled quotes, CRLF, BOM and blank lines", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\n\n'), [["a", "b"], ["x, y", 'he said "hi"']]);
  assert.deepEqual(parseCsv('a,"multi\nline"\n'), [["a", "multi\nline"]]);
  assert.equal(parseCsv('a,"open'), null);
});

test("dates: ISO, day-first and month names; impossible dates rejected; TBC is no date", () => {
  assert.deepEqual(parseLocalDate("2027-03-07"), { ok: true, date: "2027-03-07" });
  assert.deepEqual(parseLocalDate("7/3/2027"), { ok: true, date: "2027-03-07" });
  assert.deepEqual(parseLocalDate("07-03-2027"), { ok: true, date: "2027-03-07" });
  assert.deepEqual(parseLocalDate("7 Mar 2027"), { ok: true, date: "2027-03-07" });
  assert.deepEqual(parseLocalDate("17 Agustus 2027"), { ok: true, date: "2027-08-17" });
  assert.deepEqual(parseLocalDate("TBC"), { ok: true, date: null });
  for (const bad of ["31/02/2027", "2027-13-01", "03/07/27", "next spring", "1999-01-01"]) assert.equal(parseLocalDate(bad).ok, false, bad);
});

test("disciplines are road or trail only", () => {
  assert.equal(parseDiscipline(" Road "), "road");
  assert.equal(parseDiscipline("Trail Run"), "trail");
  for (const bad of ["ultra", "track", "virtual", ""]) assert.equal(parseDiscipline(bad), null, bad);
});

test("distances parse to metres with stable labels, dedupe and sort; bare numbers are refused", () => {
  const r = parseDistances("21K, 5K; HM / 10 km & 50 mi", "road");
  assert.equal(r.ok, true);
  assert.deepEqual(r.categories.map(c => [c.label, c.distanceM]), [["5K", 5000], ["10K", 10000], ["21K", 21000], ["Half marathon", 21097.5], ["50 mi", 80467.2]]);
  assert.deepEqual(parseDistances("FM", "road").categories.map(c => c.distanceM), [42195]);
  assert.deepEqual(parseDistances("5K, 5 km", "trail").categories.length, 1);
  assert.deepEqual(parseDistances("21, 10K", "road"), { ok: false, bad: ["21"] });
  assert.equal(parseDistances("", "road").ok, false);
});

test("official links: https only, Instagram canonical paths, tracking stripped, nothing fetched", () => {
  const ok = (u) => normalizeOfficialSource(u);
  assert.deepEqual(ok("https://WWW.BaliMarathon.com/register?utm_source=ig#top").source, { kind: "website", originalUrl: "https://WWW.BaliMarathon.com/register?utm_source=ig#top", normalizedUrl: "https://www.balimarathon.com/register" });
  assert.equal(ok("https://race.example.id/?ref=uss").source.normalizedUrl, "https://race.example.id/?ref=uss");
  assert.equal(ok("https://race.example.id/").source.normalizedUrl, "https://race.example.id");
  assert.deepEqual(ok("https://instagram.com/bali.marathon?igshid=x").source, { kind: "instagram", originalUrl: "https://instagram.com/bali.marathon?igshid=x", normalizedUrl: "https://www.instagram.com/bali.marathon/" });
  assert.equal(ok("https://m.instagram.com/p/Cabc123_-/").source.normalizedUrl, "https://www.instagram.com/p/Cabc123_-/");
  assert.equal(ok("http://race.example.id").error, "SOURCE_NOT_HTTPS");
  assert.equal(ok("https://www.instagram.com/explore/").error, "SOURCE_INSTAGRAM_PATH");
  assert.equal(ok("https://www.instagram.com/a/b/c/").error, "SOURCE_INSTAGRAM_PATH");
  for (const bad of ["https://user:pw@race.example.id/", "https://race.example.id:8443/", "https://localhost/x", "javascript:alert(1)", "https://race.example.id/<x>", "race.example.id"]) assert.equal(ok(bad).ok, false, bad);
  // The 039 CHECK patterns accept every normalized result.
  const dbUrl = /^https:\/\/[^/@:?#]+(\/[^\s\u0000-\u001f\u007f<>"]*)?$/;
  for (const u of ["https://WWW.BaliMarathon.com/register?utm_source=ig#top", "https://race.example.id/?ref=uss", "https://race.example.id/", "https://instagram.com/bali.marathon"]) assert.match(ok(u).source.normalizedUrl, dbUrl, u);
});

test("a reviewer-sheet CSV becomes draft rows; bad rows are rejected with reasons, not guessed", () => {
  const csv = [HEADER,
    "Bali Marathon,2027-08-29,,Gianyar,Road,\"5K, 10K, HM, FM\",Open,https://www.balimarathon.com/,Instagram",
    "Rinjani 100,7/5/2027,9/5/2027,Lombok,Trail,\"27K, 60K, 100 mi\",Postponed,https://instagram.com/rinjani100/,Sheet tab 2",
    "Jakarta Night Run,TBC,,Jakarta,road,10K,,,Friend",
    "Bad Dates,2027-05-09,2027-05-01,Bandung,road,10K,,https://bad.example.id/,",
    "Http Link,2027-06-01,,Bandung,road,10K,,http://insecure.example.id/,",
    "Track Meet,2027-06-01,,Bandung,track,10K,,https://track.example.id/,",
    "No Unit,2027-06-01,,Bandung,road,21,,https://nounit.example.id/,",
    "<script>,2027-06-01,,Bandung,road,10K,,https://x.example.id/,",
    "bali  marathon,29/08/2027,,Gianyar,road,5K,,https://www.balimarathon.com/,dup",
  ].join("\n");
  const r = parseCatalogCsv(csv);
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows.map(x => [x.line, x.raceName, x.editionLabel, x.localStartDate, x.localEndDate]), [
    [2, "Bali Marathon", "2027", "2027-08-29", null],
    [3, "Rinjani 100", "2027", "2027-05-07", "2027-05-09"],
    [4, "Jakarta Night Run", "Date to confirm", null, null],
  ]);
  const [bali, rinjani, night] = r.rows;
  assert.deepEqual(bali.categories.map(c => c.distanceM), [5000, 10000, 21097.5, 42195]);
  assert.equal(bali.officialSource.kind, "website");
  assert.equal(bali.foundIn, "Instagram");
  assert.equal(rinjani.officialSource.normalizedUrl, "https://www.instagram.com/rinjani100/");
  assert.ok(rinjani.warnings.some(w => /Postponed/.test(w)));
  assert.equal(night.officialSource, null);
  assert.ok(night.warnings.some(w => /date review queue/.test(w)) && night.warnings.some(w => /official link/.test(w)));
  assert.deepEqual(r.rejected.map(x => x.line), [5, 6, 7, 8, 9, 10]);
  assert.match(r.rejected[0].errors.join(" "), /before the start date/);
  assert.match(r.rejected[1].errors.join(" "), /https/);
  assert.match(r.rejected[2].errors.join(" "), /road or trail/);
  assert.match(r.rejected[3].errors.join(" "), /Distances not recognized: 21/);
  assert.match(r.rejected[4].errors.join(" "), /Race name/);
  assert.match(r.rejected[5].errors.join(" "), /Duplicate/);
  // No row carries a publish decision: the sheet status is advice only.
  for (const row of r.rows) assert.equal("status" in row, false);
});

test("header aliases, missing columns and size limits", () => {
  assert.deepEqual(parseCatalogCsv("Race,City\nX,Y"), { ok: false, error: "IMPORT_MISSING_COLUMNS", missing: ["start", "discipline", "distances", "link"] });
  assert.equal(parseCatalogCsv("race name,date,type,distance,url\nAbc Run,2027-01-10,road,5K,https://abc.example.id/").rows.length, 1);
  assert.equal(parseCatalogCsv("").error, "IMPORT_EMPTY");
  assert.equal(parseCatalogCsv(HEADER).error, "IMPORT_EMPTY");
  assert.equal(parseCatalogCsv(HEADER + "\n" + "x,".repeat(300_000)).error, "IMPORT_TOO_LARGE");
  const many = [HEADER, ...Array.from({ length: IMPORT_LIMITS.maxRows + 1 }, (_, i) => `Run ${i},2027-01-01,,X,road,5K,,https://r${i}.example.id/,`)].join("\n");
  assert.equal(parseCatalogCsv(many).error, "IMPORT_TOO_MANY_ROWS");
  assert.equal(parseCatalogCsv(HEADER + '\nA,"unterminated').error, "IMPORT_BAD_CSV");
});
