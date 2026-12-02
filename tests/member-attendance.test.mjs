// D4.3 + 6.5 member overview: attendance history/stats from check_ins, next confirmed run with
// pass state, bounded own activity. PGlite with synthetic accounts; no cross-member access.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { randomUUID, randomBytes } from "node:crypto";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../scripts/database/migrations.mjs";

const require = createRequire(import.meta.url), ts = require("typescript"), pg = new PGlite({ extensions: { citext, pgcrypto } });
let current = null, failDb = false;
const query = async (text, params = []) => { if (failDb) throw Error("PRIVATE SQL"); return (await pg.query(text, params)).rows; };
const modules = new Map();
function load(file) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file).exports;
  const m = { exports: {} };
  modules.set(file, m);
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const req = s => {
    if (s === "server-only") return {};
    if (s === "@/lib/db") return { query, getSql: () => ({}) };
    if (s === "./account-provisioning") return { getCurrentAccount: async () => current };
    if (s.startsWith("@/")) return load(resolve(s.slice(2) + ".ts"));
    if (s.startsWith(".")) return load(resolve(dirname(file), s + ".ts"));
    return require(s);
  };
  vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(req, m, m.exports);
  return m.exports;
}
const migrations = await loadMigrations(new URL("../database/migrations/", import.meta.url));
before(async () => migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, migrations));
after(async () => pg.close());
const attendance = load("lib/checkin/member-attendance.ts");
const summary = load("lib/member/dashboard-summary.ts");

async function member(status = "active") {
  const a = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,CASE WHEN $3<>'pending_verification' THEN now() END) RETURNING *", [randomUUID(), randomUUID() + "@example.test", status]))[0];
  return { id: a.id, email: a.email, status: a.status, emailVerifiedAt: a.email_verified_at };
}
async function event(title = "Run", startsIn = "-1 day", extra = {}) {
  const status = extra.status ?? "registration_open", visibility = extra.visibility ?? "public";
  return (await query(`INSERT INTO uss.events(slug,title,starts_at,status,visibility,venue_name) VALUES($1,$2,now()+$3::interval,$4,$5,'GBK Gate 5') RETURNING *`, [randomUUID(), title, startsIn, status, visibility]))[0];
}
async function register(account, ev, status = "confirmed") {
  return (await query("INSERT INTO uss.event_registrations(event_id,account_id,status,cancelled_at) VALUES($1,$2,$3,CASE WHEN $3='cancelled' THEN now() END) RETURNING *", [ev.id, account.id, status]))[0];
}
async function checkIn(account, at, title = "Run") {
  const ev = await event(title), reg = await register(account, ev);
  await query("INSERT INTO uss.check_ins(registration_id,event_id,checked_in_at) VALUES($1,$2,$3)", [reg.id, ev.id, at]);
  return { ev, reg };
}
// Monday 00:00 WIB of the week `weeksAgo` weeks before the current one, plus an offset in hours.
async function weekAt(weeksAgo, hours = 12) {
  const [row] = await query(`SELECT ((date_trunc('week', now() AT TIME ZONE 'Asia/Jakarta') - make_interval(weeks=>$1::int) + make_interval(hours=>$2::int)) AT TIME ZONE 'Asia/Jakarta') AS at`, [weeksAgo, hours]);
  return new Date(Math.min(new Date(row.at).getTime(), Date.now() - 60_000)).toISOString();
}

test("registrations alone are never attendance; check-ins are, including after a later cancellation", async () => {
  const runner = await member(); current = runner;
  const future = await event("Future", "+2 days"); await register(runner, future);
  const waitlisted = await event("Waitlisted", "-3 days"); await register(runner, waitlisted, "waitlisted");
  let page = await attendance.readOwnAttendance(undefined);
  assert.equal(page.stats.total, 0);
  assert.deepEqual(page.entries, []);
  const { reg } = await checkIn(runner, new Date(Date.now() - 3600_000).toISOString(), "Crew Run");
  await query("UPDATE uss.event_registrations SET status='cancelled',cancelled_at=now() WHERE id=$1", [reg.id]);
  page = await attendance.readOwnAttendance(undefined);
  assert.equal(page.stats.total, 1);
  assert.equal(page.entries[0].title, "Crew Run");
  assert.equal(page.entries[0].registrationCancelled, true);
  // Future-dated rows (clock skew) are ignored.
  await checkIn(runner, new Date(Date.now() + 86400_000).toISOString(), "Skewed");
  assert.equal((await attendance.readOwnAttendance(undefined)).stats.total, 1);
});

test("history never crosses members and refuses inactive or anonymous callers", async () => {
  const a = await member(), b = await member();
  await checkIn(a, new Date(Date.now() - 7200_000).toISOString(), "A private run");
  current = b;
  const page = await attendance.readOwnAttendance(undefined);
  assert.equal(page.stats.total, 0);
  assert.ok(!JSON.stringify(page).includes("A private run"));
  const [aCheckIn] = await query("SELECT c.id,c.checked_in_at FROM uss.check_ins c JOIN uss.event_registrations r ON r.id=c.registration_id WHERE r.account_id=$1", [a.id]);
  const forged = new Date(aCheckIn.checked_in_at.getTime() + 1000).toISOString().replace("Z", "000Z") + "," + aCheckIn.id;
  assert.equal((await attendance.readOwnAttendance(forged)).entries.length, 0, "a cursor from another member reveals nothing");
  for (const who of [null, await member("suspended"), await member("deactivated"), await member("pending_verification")]) {
    current = who;
    assert.equal(await attendance.readOwnAttendance(undefined), null);
    await assert.rejects(summary.readMemberDashboardSummary());
  }
});

test("keyset pagination is bounded and stable; malformed cursors restart at the newest page", async () => {
  const runner = await member(); current = runner;
  for (let i = 0; i < 23; i++) await checkIn(runner, new Date(Date.now() - (i + 1) * 3600_000).toISOString(), "Run " + i);
  const seen = [];
  let cursor;
  for (let pageNo = 0; pageNo < 5; pageNo++) {
    const page = await attendance.readOwnAttendance(cursor);
    assert.ok(page.entries.length <= 10);
    seen.push(...page.entries.map(e => e.title));
    if (!page.next) break;
    cursor = page.next;
  }
  assert.equal(seen.length, 23);
  assert.equal(new Set(seen).size, 23);
  assert.equal(seen[0], "Run 0");
  for (const bad of ["x", "2026-01-01T00:00:00Z," + randomUUID(), "a".repeat(200), "2026-01-01T00:00:00.000000Z,not-a-uuid,extra", 42]) {
    assert.equal((await attendance.readOwnAttendance(bad)).entries[0].title, "Run 0", String(bad));
  }
});

test("weekly streak counts consecutive Monday-start WIB weeks ending this week or last week", async () => {
  const cases = [
    [[0, 1, 2], 3],
    [[1, 2], 2],
    [[0, 2, 3], 1],
    [[2, 3], 0],
    [[], 0],
  ];
  for (const [weeks, expected] of cases) {
    const runner = await member(); current = runner;
    for (const w of weeks) await checkIn(runner, await weekAt(w));
    const stats = await summary.readAttendanceStats(runner.id);
    assert.equal(stats.streakWeeks, expected, JSON.stringify(weeks));
    assert.equal(stats.total, weeks.length);
  }
  // Two check-ins in one week count as two runs but one streak week.
  const runner = await member();
  await checkIn(runner, await weekAt(1, 2)); await checkIn(runner, await weekAt(1, 100));
  assert.deepEqual([(await summary.readAttendanceStats(runner.id)).total, (await summary.readAttendanceStats(runner.id)).streakWeeks], [2, 1]);
  // Sunday 23:30 WIB and Monday 00:30 WIB fall in different weeks.
  const edge = await member();
  await checkIn(edge, await weekAt(2, -1)); await checkIn(edge, await weekAt(1, 1));
  const [row] = await query(summary.ATTENDANCE_STATS_SQL.replace("(SELECT count(*)::int FROM ranked WHERE first <= 1 AND delta = first + position) AS streak", "(SELECT count(*)::int FROM weeks) AS streak"), [edge.id]);
  assert.equal(row.streak, 2, "timezone week boundary");
});

test("next run is the earliest own confirmed upcoming public run, with its pass state", async () => {
  const runner = await member(), other = await member(); current = runner;
  assert.deepEqual((await summary.readMemberDashboardSummary()).nextRun, { state: "ok", value: null }, "known empty, not unavailable");
  await register(runner, await event("Past", "-2 days"));
  await register(runner, await event("Waitlisted soon", "+1 day"), "waitlisted");
  await register(runner, await event("Private soon", "+1 day", { visibility: "private" }));
  await register(runner, await event("Draft soon", "+1 day", { status: "draft" }));
  await register(other, await event("Someone else's", "+1 hour"));
  const later = await event("Later", "+5 days"); await register(runner, later);
  const soon = await event("Soon", "+2 days"); const reg = await register(runner, soon);
  let next = (await summary.readMemberDashboardSummary()).nextRun.value;
  assert.equal(next.event.title, "Soon");
  assert.equal(next.event.venue, "GBK Gate 5");
  assert.equal(next.pass, "none");
  assert.equal(next.registrationId, reg.id);
  const hash = randomBytes(32).toString("hex");
  const [pass] = await query("INSERT INTO uss.event_passes(registration_id,token_hash) VALUES($1,$2) RETURNING id", [reg.id, hash]);
  next = (await summary.readMemberDashboardSummary()).nextRun.value;
  assert.equal(next.pass, "active");
  assert.ok(!JSON.stringify(next).includes(hash), "no pass token material");
  await query("UPDATE uss.event_passes SET status='revoked',revoked_at=now() WHERE id=$1", [pass.id]);
  assert.equal((await summary.readMemberDashboardSummary()).nextRun.value.pass, "revoked");
});

test("recent activity is bounded and only shows the member's own actions", async () => {
  const runner = await member(), staff = await member(); current = runner;
  for (let i = 0; i < 4; i++) await register(runner, await event("Reg " + i, "+3 days"));
  await checkIn(runner, new Date(Date.now() - 60_000).toISOString(), "Checked Run");
  await query("INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id) VALUES($1,'member.profile.updated','member_profile',$1)", [runner.id]);
  // Staff actions about this member (reviews, lookups) must never appear.
  await query("INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id) VALUES($1,'member.avatar.reviewed','member_profile',$2),($1,'member.id.looked_up','account',$2)", [staff.id, runner.id]);
  await query("INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id) VALUES($1,'member.id.looked_up','account',$1)", [runner.id]);
  const { activity } = await summary.readMemberDashboardSummary();
  assert.equal(activity.state, "ok");
  assert.ok(activity.value.length <= summary.ACTIVITY_LIMIT);
  const kinds = activity.value.map(item => item.kind);
  assert.ok(kinds.includes("profile_updated"));
  assert.ok(kinds.includes("checked_in"));
  assert.ok(!kinds.some(kind => /review|looked_up/.test(kind)), kinds.join());
  // Bound: with more than ACTIVITY_LIMIT events only the newest are returned.
  for (let i = 0; i < 10; i++) await register(runner, await event("More " + i, "+4 days"));
  const bounded = (await summary.readMemberDashboardSummary()).activity.value;
  assert.equal(bounded.length, summary.ACTIVITY_LIMIT);
  assert.ok(bounded.every(item => item.kind === "registered"));
  const times = activity.value.map(item => Date.parse(item.at));
  assert.deepEqual(times, [...times].sort((x, y) => y - x), "newest first");
});

test("each overview section degrades to unavailable independently, never to a fake zero", async () => {
  current = await member();
  const real = pg.query.bind(pg);
  pg.query = async (text, params) => { if (/date_trunc\('week'/.test(text)) throw Error("PRIVATE STATS FAILURE"); return real(text, params); };
  try {
    const result = await summary.readMemberDashboardSummary();
    assert.deepEqual(result.attendance, { state: "unavailable" });
    assert.equal(result.nextRun.state, "ok");
    assert.equal(result.activity.state, "ok");
    assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  } finally {
    pg.query = real;
  }
});
