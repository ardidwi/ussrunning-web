// Owner decisions 2026-12-11 for Event Crew: default expiry, personal-account note, no crew walk-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const load = path => {
  const js = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", js)(module, module.exports);
  return module.exports;
};
const { crewExpiryDefault, localInputValue } = load("features/check-in/crew-expiry.ts");
const now = Date.parse("2026-12-11T00:00:00Z");

test("default expiry is the end of the check-in window plus three hours", () => {
  assert.equal(crewExpiryDefault("2026-12-20T03:00:00.000Z", "2026-12-20T05:00:00.000Z", now), "2026-12-20T06:00:00.000Z");
});
test("without a check-in close time the run end is used, as check-in itself does", () => {
  assert.equal(crewExpiryDefault(null, "2026-12-20T05:00:00.000Z", now), "2026-12-20T08:00:00.000Z");
});
test("no suggestion when the window is unknown or the default is already past", () => {
  assert.equal(crewExpiryDefault(null, null, now), null);
  assert.equal(crewExpiryDefault("2026-12-10T20:00:00.000Z", null, now), null);
});
test("the suggestion is shown in the browser's local time format", () => {
  assert.match(localInputValue("2026-12-20T06:00:00.000Z"), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
});
test("assign form keeps the expiry required and warns against shared logins", () => {
  const form = readFileSync("features/check-in/components/CrewAssignmentForm.tsx", "utf8");
  assert.match(form, /name="expiry" type="datetime-local" required/);
  assert.match(form, /own personal USS account\. Never share a login/);
  assert.match(readFileSync("features/check-in/components/CrewAssignmentWorkspace.tsx", "utf8"), /crewExpiryDefault\(run\.data\.checkinClosesAt, run\.data\.endsAt\)/);
});
test("crew code has no walk-in path; walk-ins stay with admins", () => {
  for (const f of ["lib/checkin/event-crew-actions.ts", "lib/checkin/event-crew-repository.ts", "features/check-in/components/CrewScanner.tsx", "features/check-in/components/CrewWorkspace.tsx"])
    assert.doesNotMatch(readFileSync(f, "utf8"), /walk[-_ ]?in/i, f);
});
