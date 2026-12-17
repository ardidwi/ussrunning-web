// Add to Calendar golden fixtures (owner brief p. 10). Expected Google URLs and .ics bytes are read verbatim from
// docs/design/USS-CALENDAR-GOLDEN-FIXTURES.md, so code and the reviewed oracle cannot drift apart. Synthetic only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";

const cal = loader()("lib/races/calendar.ts");
const doc = readFileSync("docs/design/USS-CALENDAR-GOLDEN-FIXTURES.md", "utf8").replace(/\r\n/g, "\n");
const FIXED_NOW = new Date("2026-12-17T07:00:00Z");
const DTSTAMP = "20261217T070000Z";

/** Section body between "### <title>" and the next heading. */
function section(title) {
  const start = doc.indexOf(`### ${title}`);
  assert.ok(start >= 0, `fixture section ${title}`);
  const rest = doc.slice(start + 4);
  const end = rest.search(/\n##+ /);
  return end < 0 ? rest : rest.slice(0, end);
}
const fence = (body, lang) => body.match(new RegExp("```" + lang + "\\n([\\s\\S]*?)\\n```"))[1];
/** Displayed lines become wire bytes: CRLF after every physical line, including the last. */
const wire = (body) => fence(body, "ics").split("\n").join("\r\n") + "\r\n";

const base = { state: "registered", editionStatus: "published", endDate: null, timezone: "Asia/Jakarta", sources: [],
  // Private fields an EntryView carries: they must never reach the export.
  id: "4f0b2a51-9d39-4c2a-8a0e-7a3f2c1d9e01", targetSeconds: 6543, targetKind: "duration", supportInterest: true, version: 7 };
const eligible = [
  { id: "CAL-01 - Single-day", n: 1, reminder: "P1D", entry: { raceName: "Forest Loop", categoryLabel: "15K", startDate: "2027-01-16", city: "Bogor" } },
  { id: "CAL-02 - Multi-day", n: 2, reminder: "none", entry: { raceName: "Valley Miles", categoryLabel: "50K", startDate: "2027-05-07", endDate: "2027-05-09", city: "Banyuwangi", state: "planning" } },
  { id: "CAL-03 - Month boundary", n: 3, reminder: "P7D", entry: { raceName: "River Run", categoryLabel: "10K", startDate: "2027-01-31", endDate: "2027-02-01", city: "Surakarta", state: "planning" } },
  { id: "CAL-04 - Year boundary", n: 4, reminder: "P1D", entry: { raceName: "New Year Trail", categoryLabel: "20K", startDate: "2027-12-31", endDate: "2028-01-01", city: "Bandung" } },
  { id: "CAL-05 - Leap boundary", n: 5, reminder: "none", entry: { raceName: "Leap Loop", categoryLabel: "5K", startDate: "2028-02-28", endDate: "2028-02-29", city: "Malang", state: "planning" } },
  { id: "CAL-06 - Timezone mismatch and UTF-8 escaping/folding", n: 6, reminder: "P7D", entry: {
    raceName: "Dawn, Hills; Loop", categoryLabel: "30K", startDate: "2027-06-06", endDate: "2027-06-06", timezone: "Pacific/Auckland",
    city: "Kota Uji, Café Élan; Jalur\\Utara\nSão Bento – Élévation – Kota Uji ÉÉÉ",
    sources: [{ kind: "instagram", url: "https://www.instagram.com/unreviewed/", reviewState: "unreviewed" },
      { kind: "website", url: "https://race.example.test/info?a=1&b=2", reviewState: "verified" }] } },
  { id: "CAL-07 - Race-local today (timezone boundary)", n: 7, reminder: "none", now: new Date("2027-01-01T11:30:00Z"),
    entry: { raceName: "Daylight Run", categoryLabel: "5K", startDate: "2027-01-02", city: "Apia", timezone: "Pacific/Apia", state: "planning" } },
];

for (const fx of eligible) {
  test(`${fx.id}: exact Google URL and .ics bytes`, () => {
    const result = cal.calendarEligibility({ ...base, ...fx.entry }, fx.now ?? FIXED_NOW);
    assert.equal(result.ok, true, JSON.stringify(result));
    const body = section(fx.id);
    assert.equal(cal.googleCalendarUrl(result.event), fence(body, "text"));
    const ics = cal.buildIcs(result.event, { uid: `fixture-0${fx.n}@ussrunning.com`, dtstamp: DTSTAMP, reminder: fx.reminder });
    assert.equal(ics, wire(body));
    for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line, "utf8") <= 75, line);
    assert.doesNotMatch(ics + cal.googleCalendarUrl(result.event), /4f0b2a51|6543|duration|instagram\.com\/unreviewed/);
  });
}

test("CAL-06 folding is reversible and never splits a UTF-8 code point", () => {
  const event = cal.calendarEligibility({ ...base, ...eligible[5].entry }, FIXED_NOW).event;
  const ics = cal.buildIcs(event, { uid: "fixture-06@ussrunning.com", dtstamp: DTSTAMP, reminder: "P7D" });
  const location = ics.split("\r\n").filter((l, i, all) => l.startsWith("LOCATION:") || (l.startsWith(" ") && all[i - 1]?.startsWith("LOCATION:")));
  assert.deepEqual(location.map((l) => Buffer.byteLength(l, "utf8")), [75, 20]);
  assert.ok(!ics.includes("�"));
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /LOCATION:Kota Uji\\, Café Élan\\; Jalur\\\\Utara\\nSão Bento – Élévation – Kota Uji ÉÉÉ\r\n/);
});

test("reminder variants change only the alarm: same Google URL, UID and dates", () => {
  const event = cal.calendarEligibility({ ...base, ...eligible[0].entry }, FIXED_NOW).event;
  const url = cal.googleCalendarUrl(event);
  for (const [title, reminder] of [["None", "none"], ["-P7D", "P7D"]]) {
    const body = section(title);
    assert.equal(cal.buildIcs(event, { uid: "fixture-01@ussrunning.com", dtstamp: DTSTAMP, reminder }), wire(body));
    assert.equal(cal.googleCalendarUrl(event), url);
  }
  assert.equal(cal.parseReminder(null), "P1D");
  assert.equal(cal.parseReminder("none"), "none");
  assert.equal(cal.parseReminder("P7D"), "P7D");
  assert.equal(cal.parseReminder("-P30D"), "P1D");
});

const blocked = [
  ["CAL-08 TBC / missing date", { startDate: null, state: "planning" }, "date_unknown"],
  ["CAL-09 Postponed", { startDate: "2027-05-01", editionStatus: "postponed" }, "postponed"],
  ["CAL-10 Cancelled", { startDate: "2027-05-01", editionStatus: "cancelled", state: "planning" }, "cancelled"],
  ["CAL-11 Withdrawn", { startDate: "2027-05-01", state: "withdrawn" }, "withdrawn"],
  ["CAL-12 Past", { startDate: "2026-12-16" }, "past"],
  ["CAL-14 Invalid non-leap date", { startDate: "2027-02-29", state: "planning" }, "invalid_range"],
  ["CAL-15 End before start", { startDate: "2027-06-10", endDate: "2027-06-09", state: "planning" }, "invalid_range"],
  ["CAL-17 Unpublished", { startDate: "2027-05-01", editionStatus: "draft", state: "planning" }, "unavailable"],
  ["CAL-18 Unknown timezone", { startDate: "2027-05-01", timezone: "Mars/Olympus_Mons", state: "planning" }, "unavailable"],
  ["Archived edition", { startDate: "2027-05-01", editionStatus: "archived" }, "unavailable"],
  ["Malformed date text", { startDate: "2027-5-1" }, "invalid_range"],
  // Owner decision 17 Dec 2026: a multi-day race that already started is no longer offered.
  ["Multi-day race already started", { startDate: "2026-12-16", endDate: "2026-12-18" }, "past"],
];
for (const [name, entry, reason] of blocked) {
  test(`${name}: no export, reason ${reason}`, () => {
    const result = cal.calendarEligibility({ ...base, raceName: "Generic Race", categoryLabel: "10K", city: "Jakarta", ...entry }, FIXED_NOW);
    assert.deepEqual(result, { ok: false, reason });
    assert.ok(cal.CALENDAR_BLOCK_MESSAGE[reason]);
  });
}

test("race-local today is eligible; tomorrow and today are judged in the race time zone, not the browser's", () => {
  const entry = { ...base, raceName: "Generic Race", categoryLabel: "10K", city: "Jakarta", startDate: "2026-12-17" };
  assert.equal(cal.calendarEligibility(entry, FIXED_NOW).ok, true);
  // 2026-12-17T18:00Z is already 18 Dec in Jakarta: the 17 Dec race is past there.
  assert.deepEqual(cal.calendarEligibility(entry, new Date("2026-12-17T18:00:00Z")), { ok: false, reason: "past" });
});

test("calendar date helpers: Gregorian validation, exclusive end, timestamp, filename, official link", () => {
  assert.equal(cal.isCalendarDate("2028-02-29"), true);
  assert.equal(cal.isCalendarDate("2027-02-29"), false);
  assert.equal(cal.isCalendarDate("2027-13-01"), false);
  assert.equal(cal.nextDay("2027-12-31"), "2028-01-01");
  assert.equal(cal.nextDay("2028-02-28"), "2028-02-29");
  assert.equal(cal.icsTimestamp(new Date("2027-03-04T05:06:07.890Z")), "20270304T050607Z");
  assert.equal(cal.icsFilename({ summary: "Dawn, Hills; Loop 30K", start: "2027-06-06" }), "dawn-hills-loop-30k-2027-06-06.ics");
  assert.equal(cal.icsFilename({ summary: "ÉÉÉ", start: "2027-06-06" }), "eee-2027-06-06.ics");
  assert.equal(cal.icsFilename({ summary: "東京", start: "2027-06-06" }), "race-2027-06-06.ics");
  assert.equal(cal.officialLink([{ kind: "instagram", url: "https://www.instagram.com/x/", reviewState: "verified" },
    { kind: "website", url: "https://x.example.test/", reviewState: "verified" }]), "https://x.example.test/");
  assert.equal(cal.officialLink([{ kind: "website", url: "https://x.example.test/", reviewState: "stale" }]), null);
  assert.equal(cal.officialLink([{ kind: "website", url: "http://x.example.test/", reviewState: "verified" }]), null);
});
