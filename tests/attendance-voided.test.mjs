// 036 step 1: a voided (corrected) check-in never counts as attendance in views, counts or capacity.
// Scanner/crew write paths are handled in step 2 and listed separately below.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const files = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : []; });
const SCANNER_PATH = new Set(["lib/checkin/check-in-repository.ts", "lib/checkin/event-crew-repository.ts", "lib/system-health/checks/platform.ts",
  // The corrections screen must see voided rows to show them as "corrected"; it never counts them as attended.
  "lib/checkin/attendance-correction-actions.ts"].map(p => join(...p.split("/"))));
// One SQL statement fragment per check_ins reference: up to the next statement boundary.
const reads = [];
for (const f of [...files("lib"), ...files("features"), ...files("app")]) {
  if (SCANNER_PATH.has(f)) continue;
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/uss\.check_ins\b/g)) {
    if (/INSERT INTO\s*$/.test(src.slice(Math.max(0, m.index - 20), m.index))) continue;
    const line = src.slice(src.lastIndexOf("\n", m.index) + 1, m.index);
    if (/^\s*(\*|\/\/|\/\*)/.test(line)) continue; // comments
    reads.push({ f, at: src.slice(0, m.index).split("\n").length, window: src.slice(m.index, m.index + 400) });
  }
}

test("every attendance read outside the scanner excludes voided check-ins", () => {
  assert.ok(reads.length >= 12, `expected the known readers, found ${reads.length}`);
  for (const r of reads.filter(r => !r.f.includes("data-rights")))
    assert.match(r.window, /voided_at IS NULL/, `${r.f}:${r.at} reads check-ins without excluding voided rows`);
});
test("the member's own data export keeps a voided check-in, marked as corrected", () => {
  const src = readFileSync("lib/data-rights/data-rights-repository.ts", "utf8");
  assert.match(src, /'status', CASE WHEN c\.voided_at IS NULL THEN 'attended' ELSE 'corrected_not_attended' END/);
});
test("health checks include 036 and its guarded routines", () => {
  assert.match(readFileSync("lib/system-health/checks/platform.ts", "utf8"), /REPO_LATEST_MIGRATION = "0(3[6-9]|4[0-9])"/);
  const priv = readFileSync("lib/system-health/runtime-privileges.mjs", "utf8");
  assert.match(priv, /uss\.correct_attendance\(uuid,uuid,uuid,text,text,timestamptz\)/);
  assert.match(priv, /uss\.purge_event_crew_history\(boolean,text\)/);
  assert.match(priv, /'uss\.check_in_corrections'/);
});
