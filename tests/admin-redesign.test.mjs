import test from "node:test";
import assert from "node:assert/strict";
import { loader } from "./frontend-loader.mjs";

const load = loader();
const { overviewAttention, controlRoomGreeting, CREATE_EVENT_LINK } = load("features/cms/overview-model.ts");
const { CMS_MODULES } = load("features/cms/navigation.ts");
const ok = value => ({ state: "ok", value });
const overview = {
  membersByStatus: ok({ pending_verification: 3, active: 25, suspended: 0, deactivated: 1 }),
  avatarQueue: ok(0),
  failedNotifications: { state: "unavailable" },
  openDataRequests: { state: "hidden" },
};

test("attention preserves zero, unavailable, and permission-hidden states", () => {
  const result = overviewAttention(overview);
  assert.deepEqual(result.badges, { members: 3 });
  assert.deepEqual(result.clear, ["photos waiting"]);
  assert.equal(result.unavailable, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].href, "/admin?module=members&status=pending_verification");
  assert.equal(overviewAttention(null).unavailable, true);
});

test("configuration items are individual and link to the protected health view", () => {
  const result = overviewAttention(overview, [
    { title: "Event passes need setup", detail: "Setup needed." },
    { title: "Scheduler needs setup", detail: "Setup needed." },
  ]);
  assert.equal(result.badges.settings, 2);
  assert.deepEqual(result.items.slice(1).map(({ count, href }) => [count, href]), [
    [1, "/admin?module=settings&view=health"],
    [1, "/admin?module=settings&view=health"],
  ]);
});

test("Control Room link destinations and permissions are unchanged", () => {
  const byId = Object.fromEntries(CMS_MODULES.map(module => [module.id, module]));
  assert.equal(CREATE_EVENT_LINK, "/admin?module=events&view=create");
  assert.equal(byId.notifications.group, "system");
  assert.deepEqual(byId.notifications.permissions, ["events.manage"]);
  assert.deepEqual(byId.roles.permissions, ["roles.manage"]);
  assert.deepEqual(byId["data-rights"].permissions, ["users.manage"]);
  assert.deepEqual(byId.settings.permissions, ["settings.manage"]);
});

test("greeting changes at noon and 18:00 in Jakarta", () => {
  assert.equal(controlRoomGreeting(new Date("2026-12-07T04:59:00Z")), "Good morning.");
  assert.equal(controlRoomGreeting(new Date("2026-12-07T05:00:00Z")), "Good afternoon.");
  assert.equal(controlRoomGreeting(new Date("2026-12-07T10:59:00Z")), "Good afternoon.");
  assert.equal(controlRoomGreeting(new Date("2026-12-07T11:00:00Z")), "Good evening.");
});
