// 037 step 3: 10-minute re-auth for the owner-approved sensitive-action list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
const src=f=>readFileSync(f,'utf8');
let started=null;
class AccountError extends Error{constructor(code){super(code);this.code=code;}}
function loadReauth(){
 const m={exports:{}},code=ts.transpileModule(src('lib/authz/reauth.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const req=s=>{if(s==='server-only')return{};if(s==='@/lib/auth/errors')return{AccountError};if(s==='@/lib/auth/session')return{getSessionStartedAt:async()=>{if(started==='throw')throw Error('provider down');return started;}};throw Error('Unmocked '+s);};
 vm.runInThisContext('(function(require,module,exports){'+code+'\n})')(req,m,m.exports);return m.exports;
}
const reauth=loadReauth();

test('window is 10 minutes; a missing, unreadable, future or stale sign-in time requires signing in again',async()=>{
 const now=Date.parse('2026-12-11T10:00:00Z'),at=min=>new Date(now-min*60e3).toISOString();
 assert.equal(reauth.REAUTH_WINDOW_MINUTES,10);
 assert.equal(reauth.signedInRecently(at(0),now),true);
 assert.equal(reauth.signedInRecently(at(9.9),now),true);
 assert.equal(reauth.signedInRecently(at(10.1),now),false);
 assert.equal(reauth.signedInRecently(at(-5),now),false,'start time in the future is not trusted');
 for(const bad of [null,'','not a date'])assert.equal(reauth.signedInRecently(bad,now),false);
 started=new Date().toISOString();await reauth.requireRecentSignIn();
 for(const value of [null,'throw',new Date(Date.now()-11*60e3).toISOString()]){started=value;await assert.rejects(reauth.requireRecentSignIn(),e=>e instanceof AccountError&&e.code==='REAUTH_REQUIRED');}
});

// Every server entry point on the approved list checks re-auth AFTER its permission check.
const SITES=[
 ['lib/admin-roles/role-service.ts',/requirePermission\('roles\.manage'\);\s*await requireRecentSignIn\(\);/,'role grant/revoke'],
 ['lib/admin-users/user-service.ts',/requirePermission\('users\.manage'\);\s*await requireRecentSignIn\(\);\s*const v = userMutation/,'suspend/activate/deactivate'],
 ['lib/admin-users/user-service.ts',/requirePermission\('users\.manage'\);\s*await requireRecentSignIn\(\);\s*const v = userSessionRevocation/,'admin sign out all devices'],
 ['lib/checkin/event-crew-actions.ts',/requirePermission\("roles\.manage"\);\s*await requireRecentSignIn\(\);/,'crew assignment'],
 ['lib/checkin/attendance-correction-actions.ts',/requirePermission\("events\.manage"\);\s*await requireRecentSignIn\(\);\s*if \(!input/,'attendance correction'],
 ['lib/data-rights/data-rights-service.ts',/DATA_RIGHTS_PERMISSIONS\.export\);\s*await requireRecentSignIn\(\);/,'member data export'],
 ['lib/data-rights/data-rights-service.ts',/DATA_RIGHTS_PERMISSIONS\.manage\);\s*await requireRecentSignIn\(\);\s*const v = decisionInput/,'erasure approval'],
 ['lib/data-rights/data-rights-service.ts',/DATA_RIGHTS_PERMISSIONS\.manage\);\s*await requireRecentSignIn\(\);\s*const v = executionInput/,'erasure execution'],
 ['lib/settings/settings-service.ts',/await authorize\(\);\s*await requireRecentSignIn\(\);\s*let key/,'email copy publish'],
 ['lib/settings/settings-service.ts',/await authorize\(\);\s*await requireRecentSignIn\(\);\s*if \(!input/,'contact settings'],
 ['lib/registrations/registration-service.ts',/actor\(true\);\s*await requireRecentSignIn\(\);\s*const v = participantExport/,'participant export'],
 ['lib/passes/pass-service.ts',/actor\(managed\);\s*if\(managed&&issue\) await requireRecentSignIn\(\);/,'manual pass create'],
 ['lib/passes/pass-service.ts',/actor\(true\);await requireRecentSignIn\(\);\s*const v=revocation/,'manual pass revoke'],
 ['lib/events/event-service.ts',/if \(v\.status === 'cancelled' \|\| v\.status === 'archived'\)\s*await requireRecentSignIn\(\);/,'event cancel/archive'],
 ['lib/auth/flow-actions.ts',/requireActiveAccount\(\)\)\.id;\s*await requireRecentSignIn\(\);/,'member sign out all devices'],
];
for(const [file,pattern,name] of SITES)test('re-auth enforced: '+name,()=>assert.match(src(file),pattern));

test('own sign-in email cannot be changed in the app: the provider change-email route stays closed',()=>{
 assert.match(src('app/api/auth/[...path]/route.ts'),/change-email/);
 assert.doesNotMatch(src('lib/auth/flow-actions.ts')+src('lib/auth/flow-service.ts'),/changeEmail|change-email/);
});

test('each screen sends REAUTH_REQUIRED to /login?reason=reauth and back, without showing an error',()=>{
 const helper=src('lib/auth/reauth-redirect.ts');
 assert.match(helper,/\/login\?reason=reauth&returnTo=\$\{encodeURIComponent\(returnTo\)\}/);
 for(const file of ['features/check-in/components/AttendanceCorrectionForm.tsx','features/check-in/components/CrewAssignmentForm.tsx','features/data-rights-cms/DeletionRequestActions.tsx','features/events-cms/ParticipantControls.tsx','features/events-cms/EventEditor.tsx','features/member-dashboard/components/DataRightsSettings.tsx','features/member-dashboard/components/SignOutEverywhere.tsx','features/members-cms/AccountActions.tsx','features/settings-cms/ContactSettingsEditor.tsx','features/settings-cms/EmailSettingsEditor.tsx'])
  assert.match(src(file),/redirectForReauth\(result\.code\)/,file);
 assert.match(src('app/api/member/data-export/route.ts'),/REAUTH_REQUIRED: 401/);
});
