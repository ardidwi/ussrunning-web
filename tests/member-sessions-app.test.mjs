// 037 step 1: login notices, sign-out-all wiring and the admin action. Static + pure checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const src=f=>readFileSync(f,'utf8');
const notice=(()=>{const m={exports:{}};new Function('module','exports',ts.transpileModule(src('lib/auth/login-notice.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);return m.exports;})();

test('/login explains idle, signed out everywhere and re-auth in plain English; unknown reasons show nothing',()=>{
  for(const r of ['idle','signed_out_all','reauth','session-expired']){const n=notice.loginNotice(r);assert.ok(n?.title&&n.body,r);assert.doesNotMatch(n.title+n.body,/_|[A-Z]{4,}/);}
  assert.match(notice.loginNotice('idle').title,/2 hours/);
  assert.equal(notice.loginNotice('toString'),null);assert.equal(notice.loginNotice('<script>'),null);assert.equal(notice.loginNotice(['idle']),null);
  assert.equal(notice.keepsSignInForm('reauth'),true);assert.equal(notice.keepsSignInForm('session-expired'),true);
  assert.equal(notice.keepsSignInForm('idle'),false);assert.equal(notice.keepsSignInForm('signed_out_all'),false);
  assert.match(src('app/login/page.tsx'),/notice=\{loginNotice\(params\.reason\)\}/);
});
test('member sign out all devices: own cutoff, provider revoke best effort, then signed out to /login',()=>{
  const a=src('lib/auth/flow-actions.ts');
  assert.match(a,/uss\.revoke_account_sessions\(\$1,\$1,NULL\)/);
  assert.match(a,/revokeSessions\(\)/);
  assert.match(a,/redirect\("\/login\?reason=signed_out_all"\)/);
  assert.match(src('app/dashboard/settings/page.tsx'),/<SignOutEverywhere \/>/);
});
test('admin sign out all devices: users.manage, reason required, never on own account, mapped codes',()=>{
  const s=src('lib/admin-users/user-service.ts');
  assert.match(s,/signOutUserEverywhere[\s\S]*requirePermission\('users\.manage'\)[\s\S]*USER_SELF_ACTION_FORBIDDEN[\s\S]*revoke_account_sessions\(\$1,\$2,\$3\)/);
  assert.match(src('lib/admin-users/user-validation.ts'),/userSessionRevocation[\s\S]*object\(value, \['id', 'reason'\]\)/);
  assert.match(src('features/members-cms/AccountActions.tsx'),/kind: "sessions"/);
});
test('every account read goes through the session cutoff',()=>{
  assert.match(src('lib/auth/account-provisioning.ts'),/if \(await readSessionEnd\(user\.providerUserId, await getSessionStartedAt\(\)\)\) return null;/);
  assert.match(src('lib/auth/signed-in.ts'),/readSessionEnd\(user\.providerUserId, await getSessionStartedAt\(\)\)/);
});
