// 037 step 2: 2-hour admin idle timeout. Pure + static checks; the clock itself is covered by member-sessions-db.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=f=>readFileSync(f,'utf8');
// idleApplies mirrors this rule; kept literal here so a change to it is a visible test change.
const idleApplies=(roles,perms)=>roles.some(r=>r==='admin'||r==='super_admin')&&perms.some(p=>!p.endsWith('.self'));

test('idle timeout applies to admins and super admins on CMS work only; crew-only and member self-service excluded',()=>{
  const lib=src('lib/authz/admin-idle.ts');
  assert.match(lib,/const IDLE_ROLES: readonly SystemRole\[\] = \["admin", "super_admin"\];/);
  assert.match(lib,/permissions\.some\(permission => !permission\.endsWith\("\.self"\)\)/);
  assert.match(lib,/ADMIN_IDLE_MINUTES = 120/);
  assert.equal(idleApplies(['event_crew','member'],['events.checkin']),false,'crew-only scanner users are never timed out');
  assert.equal(idleApplies(['admin','member'],['profile.read.self']),false,'member dashboard is not CMS activity');
  assert.equal(idleApplies(['admin','member'],['events.checkin']),true,'an admin scanning counts as activity');
  assert.equal(idleApplies(['super_admin'],['users.manage']),true);
});
test('every CMS permission check records activity and refuses an idle session',()=>{
  const g=src('lib/authz/guards.ts');
  assert.match(g,/requirePermission[\s\S]*await enforceAdminIdle\(context, \[permission\]\);/);
  assert.match(g,/requireAnyPermission[\s\S]*await enforceAdminIdle\(context, permissions\.filter/);
  assert.match(g,/if \(state === "IDLE"\)\s*throw new AuthorizationError\("SESSION_IDLE"\);/);
  assert.match(src('lib/authz/admin-idle.ts'),/uss\.touch_admin_session\(\$1,\$2\)/);
});
test('idle route signs out only when the server finds the session idle, then explains it on /login',()=>{
  const r=src('app/admin/idle/route.ts');
  assert.match(r,/idle = error instanceof AuthorizationError && error\.code === "SESSION_IDLE";/);
  assert.match(r,/IDLE_LOGIN = "\/login\?reason=idle&returnTo=%2Fadmin"/);
  // Not idle: a live session goes back to /admin; an already-ended one (a second, racing request) to the idle sign-in.
  assert.match(r,/redirect\(presence === "none" \|\| presence === "expired" \? IDLE_LOGIN : "\/admin"\)/);
  assert.match(r,/redirect\(IDLE_LOGIN\);/);
  assert.match(src('app/admin/page.tsx'),/context\.code === "SESSION_IDLE"\) redirect\("\/admin\/idle"\)/);
  assert.match(src('app/admin/page.tsx'),/<AdminIdleWatch enabled=\{idle\} \/>/g);
});
test('browser watcher: heartbeat at most every 5 minutes on real input; expiry just after 2 hours defers to the server',()=>{
  const w=src('features/cms/AdminIdleWatch.tsx');
  assert.match(w,/IDLE_MS = 120 \* 60_000 \+ 60_000/);
  assert.match(w,/HEARTBEAT_MS = 5 \* 60_000/);
  assert.match(w,/window\.location\.assign\("\/admin\/idle"\)/);
  assert.doesNotMatch(w,/mousemove/,'pointer movement alone is not activity');
});

test("a cookieless /admin/idle request (already ended by a racing request) goes to the idle sign-in", () => {
  const source = readFileSync("proxy.ts", "utf8");
  assert.match(source, /const IDLE_LOGIN = "\/login\?reason=idle&returnTo=%2Fadmin";/);
  const signedOut = source.indexOf("!request.cookies.has(NEON_AUTH_SESSION_COOKIE_NAME)");
  const idle = source.indexOf('if (pathname === "/admin/idle") return withRequestId(NextResponse.redirect(new URL(IDLE_LOGIN, request.url)), requestId);');
  const generic = source.indexOf('login.searchParams.set("returnTo"');
  assert.ok(signedOut > 0 && idle > signedOut && generic > idle, "idle case sits in the signed-out branch, before the generic returnTo");
});
