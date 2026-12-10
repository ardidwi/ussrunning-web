import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";
const model = loader()("features/events-cms/model.ts");

test("participant status labels display in sentence case without changing filter values", () => {
  const { PARTICIPANT_STATUSES, PARTICIPANT_STATUS_LABELS, participantsHref } = loader()("features/events-cms/participants-model.ts");
  assert.deepEqual(PARTICIPANT_STATUSES.map((status) => PARTICIPANT_STATUS_LABELS[status]), ["Pending", "Confirmed", "Waitlisted", "Cancelled", "Rejected"]);
  assert.match(participantsHref({ status: "waitlisted" }), /[?&]status=waitlisted/);
});
const valid = () => ({ ...model.eventDraft(null), title: "City run", slug: "city-run", startsAt: "2026-11-08T06:00:00+07:00" });
test("Event draft defaults private without fabricated dates or identity", () => { const draft = model.eventDraft(null); assert.equal(draft.visibility, "private"); assert.equal(draft.startsAt, ""); assert.equal(draft.slug, ""); });
test("valid explicit-offset Event passes presentation checks", () => assert.deepEqual(model.validateEvent(valid(), true), {}));
test("create requires explicit unique-slug input but edit does not rename", () => { assert.ok(model.validateEvent({ ...valid(), slug: "" }, true).slug); assert.equal(Object.hasOwn(model.eventChanges(valid(), { ...valid(), title: "New title", slug: "another" }), "slug"), false); });
test("blank required title is rejected", () => assert.ok(model.validateEvent({ ...valid(), title: "" }, true).title));
test("markup is not accepted as Event content", () => assert.ok(model.validateEvent({ ...valid(), body: "<script>" }, true).body));
test("plain text paragraph breaks remain separate", () => assert.deepEqual(model.eventContent({ ...valid(), body: " First \n\n Second " }).description.paragraphs, ["First", "Second"]));
test("description enforces backend paragraph bounds", () => { assert.ok(model.validateEvent({ ...valid(), body: Array(31).fill("p").join("\n\n") }, true).body); assert.ok(model.validateEvent({ ...valid(), body: "p".repeat(2001) }, true).body); });
for (const value of ["2026-11-08T06:00", "2026-02-30T06:00:00+07:00", "wrong"]) test(`reject ambiguous/invalid timestamp ${value}`, () => assert.ok(model.validateEvent({ ...valid(), startsAt: value }, true).startsAt));
test("timezone is validated independently from absolute instant", () => { assert.ok(model.validateEvent({ ...valid(), timezone: "Invalid/Zone" }, true).timezone); assert.equal(model.eventContent({ ...valid(), timezone: "UTC" }).startsAt, valid().startsAt); });
test("display converts explicit offset in declared timezone", () => assert.match(model.eventTime("2026-11-07T23:00:00Z", "Asia/Jakarta"), /8 Nov 2026.*06:00.*Asia\/Jakarta/));
test("date ordering compares instants rather than offset strings", () => assert.ok(model.validateEvent({ ...valid(), endsAt: "2026-11-07T22:59:00Z" }, true).endsAt));
test("registration window ordering is checked", () => assert.ok(model.validateEvent({ ...valid(), registrationOpensAt: "2026-11-07T09:00:00Z", registrationClosesAt: "2026-11-07T08:00:00Z" }, true).registrationClosesAt));
for (const capacity of ["0", "-1", "1.5", "2147483648", "abc"]) test(`capacity rejects ${capacity}`, () => assert.ok(model.validateEvent({ ...valid(), capacity }, true).capacity));
test("blank cap and explicit waitlist remain configuration only", () => { assert.equal(model.eventContent(valid()).capacity, null); assert.equal(model.eventContent({ ...valid(), capacity: "50", waitlistEnabled: true }).capacity, 50); assert.equal(Object.hasOwn(model.eventContent(valid()), "remainingSlots"), false); });
test("map URLs require credential-free HTTPS", () => { for (const mapUrl of ["javascript:alert(1)", "http://example.com", "https://user:pass@example.com"]) assert.ok(model.validateEvent({ ...valid(), mapUrl }, true).mapUrl); });
test("backend lifecycle graph supplies next actions exactly", () => { assert.deepEqual(model.allowedTransitions({ status: "registration_open" }), ["registration_closed", "cancelled"]); assert.deepEqual(model.allowedTransitions({ status: "archived" }), ["draft"]); });
test("draft/private/members-only previews have no public link", () => { for (const event of [{ status: "draft", visibility: "public" }, { status: "published", visibility: "private" }, { status: "published", visibility: "members_only" }]) assert.equal(model.publicEventLink(event), null); assert.equal(model.publicEventLink({ status: "published", visibility: "public", slug: "city-run" }), "/runs/city-run"); });
for (const code of ["EVENT_CONFLICT", "EVENT_SLUG_CONFLICT", "EVENT_INVALID_TRANSITION", "EVENT_CAPACITY_CONFLICT", "EVENT_MEDIA_NOT_FOUND", "INSUFFICIENT_PERMISSION"]) test(`stable feedback ${code}`, () => assert.notEqual(model.eventMessage(code), model.eventMessage("UNKNOWN")));
test("adapter delegates typed writes and leaves operational domains alone", async () => {
  const calls = [], cache = [];
  const action = loader({ "next/cache": { revalidatePath: p => cache.push(p) }, "@/lib/events/event-actions": { createManagedEvent: async input => { calls.push(input); return { ok: true, data: { id: "server" } }; }, updateManagedEvent: async input => { calls.push(input); return { ok: false, code: "EVENT_CONFLICT" }; } }, "@/lib/media/media-service": {} })("features/events-cms/api/actions.ts");
  await action.createEditorEvent(model.eventContent(valid()));
  assert.equal(calls[0].slug, "city-run"); assert.equal(Object.hasOwn(calls[0], "accountId"), false); assert.deepEqual(cache, ["/admin", "/runs"]);
  await action.updateEditorEvent({ id: "event", expectedVersion: "opaque-server-version", changes: { title: "new" } }); assert.equal(calls[1].expectedVersion, "opaque-server-version"); assert.equal(cache.length, 2);
});
test("Events uses the existing permission and never imports registration/pass/check-in mutations", () => { const code = readFileSync("features/events-cms/api/actions.ts", "utf8"); assert.doesNotMatch(code, /registerForEvent|scanEventPass|issueEventPass|localStorage/); assert.match(readFileSync("features/cms/navigation.ts", "utf8"), /id: "events".*events.manage/); });

test("AUDIT-03: the editor exposes check-in enablement and validates the optional window", () => {
  const draft = { ...valid(), checkinEnabled: true, checkinOpensAt: "2027-01-10T08:00:00+07:00", checkinClosesAt: "2027-01-10T07:00:00+07:00" };
  assert.match(model.validateEvent(draft, true).checkinClosesAt, /Check-in close must be at or after check-in open/);
  assert.match(model.validateEvent({ ...draft, checkinOpensAt: "tomorrow" }, true).checkinOpensAt, /full date and time/);
  assert.equal(model.validateEvent({ ...draft, checkinClosesAt: null }, true).checkinClosesAt, undefined);
  assert.equal(model.eventContent(draft).checkinEnabled, true);
  assert.deepEqual(model.eventChanges(model.eventDraft(null), { ...model.eventDraft(null), checkinEnabled: true }), { checkinEnabled: true });
  const editor = readFileSync("features/events-cms/EventEditor.tsx", "utf8");
  assert.match(editor, /label="Enable check-in"/);
  assert.match(editor, /"checkinOpensAt", "Check-in opens"/);
});
