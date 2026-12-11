import {completeMemberFixture} from './member-identity-fixtures.mjs';
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import vm from 'node:vm';
import { AsyncLocalStorage } from 'node:async_hooks';
import {PGlite} from '@electric-sql/pglite';
import {citext} from '@electric-sql/pglite/contrib/citext';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {migrate,loadMigrations} from '../scripts/database/migrations.mjs';
const require=createRequire(import.meta.url),ts=require('typescript'),pg=new PGlite({extensions:{citext,pgcrypto}});
let current=null,race=null,failDb=false,afterAdmission=null;const traces=[];
const actors = new AsyncLocalStorage();
const key1=randomBytes(32).toString('hex'),key2=randomBytes(32).toString('hex');
process.env.EVENT_PASS_TOKEN_KEYS=JSON.stringify({first:key1,second:key2});process.env.EVENT_PASS_TOKEN_KEY_ID='first';
const query=async(text,params=[])=>{if(failDb)throw Error('PRIVATE EMAIL TOKEN SQL');return(await pg.query(text,params)).rows;};
const sql={query:(text,params=[])=>({text,params}),transaction:async (statements,opts)=>{assert.equal(opts.isolationLevel,'ReadCommitted');if(failDb)throw Error('PRIVATE EMAIL TOKEN SQL');traces.push(statements);const results = await pg.transaction(async tx=>{const results=[];for(let i=0;i<statements.length;i++){if(i===4&&race){const fn=race;race=null;await fn(tx);}results.push((await tx.query(statements[i].text,statements[i].params)).rows);}return results;});
 if (afterAdmission && statements.at(-1).text.includes("'registration.walk_in_added'") && results.at(-1)[0].code === 'OK') {
  const afterCommit = afterAdmission;
  afterAdmission = null;
  await afterCommit();
 }
 return results;
}};
const modules=new Map();function load(file){file=resolve(file);if(modules.has(file))return modules.get(file).exports;const m={exports:{}};modules.set(file,m);const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const req=s=>{if(s==='server-only')return{};if(s==='@/lib/auth/session')return{getSessionStartedAt:async()=>globalThis.__ussSessionStart===undefined?new Date().toISOString():globalThis.__ussSessionStart};if(s==='@/lib/db')return{query,getSql:()=>sql};if(s==='./account-provisioning')return{getCurrentAccount:async()=>actors.getStore()??current};if(s.startsWith('@/'))return load(resolve(s.slice(2)+'.ts'));if(s.startsWith('.'))return load(resolve(dirname(file),s+'.ts'));return require(s);};vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:file})(req,m,m.exports);return m.exports;}
const scanApi=load('lib/checkin/check-in-actions.ts');
const crewApi=load('lib/checkin/event-crew-actions.ts');
const correctionApi=load('lib/checkin/attendance-correction-actions.ts');
const api=load('lib/passes/pass-actions.ts'),svc=load('lib/passes/pass-service.ts'),tokens=load('lib/passes/pass-token.ts'),registrations=load('lib/registrations/registration-actions.ts');
const migrations=await loadMigrations(new URL('../database/migrations/',import.meta.url));
const adapter={query,transaction:s=>pg.transaction(async tx=>{for(const q of s)await tx.query(q.text,q.params);})};
before(async()=>migrate(adapter,migrations));after(async()=>pg.close());
const member=async(status='active',role='member')=>{const a=(await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,$3,CASE WHEN $3='active' THEN now() END) RETURNING *",[randomUUID(),randomUUID()+'@example.com',status]))[0];await query('INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2',[a.id,role]);if(status==='active')await completeMemberFixture(query,a.id);return {id:a.id,status:a.status,emailVerifiedAt:a.email_verified_at,email:a.email};};
async function fixture(status='confirmed') {const owner=await member();current=owner;const e=(await query("INSERT INTO uss.events(slug,title,starts_at,ends_at,status) VALUES($1,'Run',now()+interval '2 days',now()+interval '3 days','registration_open') RETURNING id",[randomUUID()]))[0];const r=(await query("INSERT INTO uss.event_registrations(event_id,account_id,status,cancelled_at) VALUES($1,$2,$3,CASE WHEN $3='cancelled' THEN now() END) RETURNING id",[e.id,owner.id,status]))[0];return{owner,e,r};}
const ref=f=>({eventId:f.e.id,registrationId:f.r.id});
const issue=f=>api.issueCurrentEventPass(ref(f));const read=f=>api.getCurrentEventPass(ref(f));
const good=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r.data;};
const revoke=(f,p)=>api.revokeEventPass({...ref(f),passId:p.id});
const row=async p=>(await query('SELECT * FROM uss.event_passes WHERE id=$1',[p.id]))[0];
const audits=async p=>(await query("SELECT * FROM uss.audit_logs WHERE entity_type='event_pass' AND entity_id=$1 ORDER BY created_at,id",[p.id]));
const resolvePass=(f,p)=>svc.resolveManagedPass({eventId:f.e.id,value:p.barcode.value});


async function scanFixture(){const f=await fixture(),p=good(await issue(f));await query("UPDATE uss.events SET checkin_enabled=true,checkin_opens_at=now()-interval '1 hour',checkin_closes_at=now()+interval '1 day' WHERE id=$1",[f.e.id]);const staff=await member('active','admin');current=staff;return{...f,p,staff};}
const scan=f=>scanApi.scanEventPass({eventId:f.e.id,value:f.p.barcode.value});
const attendance=f=>query('SELECT * FROM uss.check_ins WHERE registration_id=$1',[f.r.id]);
test('successful authorized scan links correct pass and emits privacy-minimal DTO',async()=>{const f=await scanFixture(),r=await scan(f);assert.equal(r.code,'CHECK_IN_SUCCESS');const d=good(r);assert.equal(d.checkIn.passId,f.p.id);assert.equal(d.event.id,f.e.id);assert.equal(d.registration.status,'confirmed');assert.equal((await attendance(f)).length,1);for(const secret of [f.owner.email,f.owner.id,f.p.barcode.value])assert.ok(!JSON.stringify(d).includes(secret));assert.deepEqual(Object.keys(d.member).sort(),['displayName','memberId','photo','photoVerified']);assert.equal(d.member.photo,null,'unconfigured private storage yields the safe no-photo state');assert.ok(!JSON.stringify(d).includes('member-avatars/'),'no storage key');});
test('repeated scan preserves original actor/time and one attendance/audit',async()=>{const f=await scanFixture(),a=good(await scan(f)),b=await scan(f);assert.equal(b.code,'ALREADY_CHECKED_IN');assert.deepEqual(good(b),a);assert.equal((await attendance(f)).length,1);const logs=await query("SELECT change_summary FROM uss.audit_logs WHERE action='check_in.created' AND entity_id=$1",[a.checkIn.id]);assert.equal(logs.length,1);assert.ok(!JSON.stringify(logs).includes(f.p.barcode.value));});
test('simultaneous duplicate scans yield one success and one already checked in',async()=>{const f=await scanFixture(),rr=await Promise.all([scan(f),scan(f)]);assert.deepEqual(rr.map(r=>r.code).sort(),['ALREADY_CHECKED_IN','CHECK_IN_SUCCESS']);assert.equal((await attendance(f)).length,1);assert.match(traces.at(-1)[3].text,/FOR UPDATE/);assert.match(traces.at(-1)[4].text,/attendance_insert/);});
test('malformed input rejected without attendance (not a card, USS ID or pass)',async()=>{const f=await scanFixture();for(const value of ['USS-UUID:'+randomUUID(),'<script>','USS-EVENT:1:short'])assert.equal((await scanApi.scanEventPass({eventId:f.e.id,value})).code,value.startsWith('USS-EVENT')?'PASS_INVALID':'MEMBER_BARCODE_INVALID');assert.equal((await scanApi.scanEventPass({eventId:f.e.id,value:'x'.repeat(2000)})).code,'PASS_INVALID');assert.equal((await attendance(f)).length,0);});
test('unknown token rejected',async()=>{const f=await scanFixture();assert.equal((await scanApi.scanEventPass({eventId:f.e.id,value:'USS-EVENT:1:'+randomBytes(32).toString('base64url')})).code,'PASS_INVALID');});
test('wrong event cannot create attendance and does not enumerate pass existence',async()=>{const f=await scanFixture(),g=await fixture();current=f.staff;assert.equal((await scanApi.scanEventPass({eventId:g.e.id,value:f.p.barcode.value})).code,'WRONG_EVENT');assert.equal((await attendance(f)).length,0);});
test('revoked pass rejected',async()=>{const f=await scanFixture();good(await revoke(f,f.p));assert.equal((await scan(f)).code,'PASS_REVOKED');});
test('cancelled registration invalidates pass and cannot scan',async()=>{const f=await scanFixture();await query("UPDATE uss.event_registrations SET status='cancelled',cancelled_at=now() WHERE id=$1",[f.r.id]);assert.equal((await scan(f)).code,'REGISTRATION_CANCELLED');assert.equal((await attendance(f)).length,0);});
test('waitlisted registration cannot scan',async()=>{const f=await scanFixture();await query("UPDATE uss.event_registrations SET status='waitlisted' WHERE id=$1",[f.r.id]);assert.equal((await scan(f)).code,'REGISTRATION_NOT_CONFIRMED');});
test('inactive owner cannot scan',async()=>{const f=await scanFixture();await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1",[f.owner.id]);assert.equal((await scan(f)).code,'ACCOUNT_INELIGIBLE');});
test('before explicit window rejected',async()=>{const f=await scanFixture();await query("UPDATE uss.events SET checkin_opens_at=now()+interval '1 hour' WHERE id=$1",[f.e.id]);assert.equal((await scan(f)).code,'CHECK_IN_NOT_OPEN');});
test('after explicit window rejected',async()=>{const f=await scanFixture();await query("UPDATE uss.events SET checkin_opens_at=now()-interval '2 hours',checkin_closes_at=now()-interval '1 hour' WHERE id=$1",[f.e.id]);assert.equal((await scan(f)).code,'CHECK_IN_CLOSED');});
test('default window follows existing event start/end',async()=>{const f=await scanFixture();await query('UPDATE uss.events SET checkin_opens_at=NULL,checkin_closes_at=NULL WHERE id=$1',[f.e.id]);assert.equal((await scan(f)).code,'CHECK_IN_NOT_OPEN');});
test('missing end/close fails closed without arbitrary hours',async()=>{const f=await scanFixture();await query('UPDATE uss.events SET ends_at=NULL,checkin_closes_at=NULL WHERE id=$1',[f.e.id]);assert.equal((await scan(f)).code,'CHECK_IN_WINDOW_UNCONFIGURED');});
test('disabled checkin rejects',async()=>{const f=await scanFixture();await query('UPDATE uss.events SET checkin_enabled=false WHERE id=$1',[f.e.id]);assert.equal((await scan(f)).code,'CHECK_IN_DISABLED');});
test('member and unauthenticated rejected',async()=>{const f=await scanFixture();current=f.owner;assert.equal((await scan(f)).code,'FORBIDDEN');current=null;assert.equal((await scan(f)).code,'UNAUTHENTICATED');});
test('pending/suspended/deactivated staff rejected',async()=>{const f=await scanFixture();for(const [state,code]of [['pending_verification','EMAIL_NOT_VERIFIED'],['suspended','ACCOUNT_SUSPENDED'],['deactivated','ACCOUNT_DEACTIVATED']]){current=await member(state,'admin');assert.equal((await scan(f)).code,code);}});
test('super admin authorized without new role',async()=>{const f=await scanFixture();current=await member('active','super_admin');assert.equal((await scan(f)).code,'CHECK_IN_SUCCESS');});
test('forged role/account input rejected',async()=>{const f=await scanFixture();for(const extra of [{accountId:f.owner.id},{role:'super_admin'}])assert.equal((await scanApi.scanEventPass({eventId:f.e.id,value:f.p.barcode.value,...extra})).code,'PASS_INVALID');});
test('post-lock staff role removal fails authority recheck',async()=>{const f=await scanFixture();race=tx=>tx.query('DELETE FROM uss.account_roles WHERE account_id=$1',[f.staff.id]);assert.equal((await scan(f)).code,'FORBIDDEN');assert.equal((await attendance(f)).length,0);});
test('post-lock cancellation cannot slip between resolver and write',async()=>{const f=await scanFixture();race=tx=>tx.query("UPDATE uss.event_registrations SET status='cancelled',cancelled_at=now() WHERE id=$1",[f.r.id]);assert.equal((await scan(f)).code,'REGISTRATION_CANCELLED');assert.equal((await attendance(f)).length,0);});
test('mandatory audit failure atomically rolls back attendance',async()=>{const f=await scanFixture();await pg.exec("CREATE FUNCTION uss.scan_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='check_in.created' THEN RAISE EXCEPTION 'private'; END IF; RETURN NEW; END $$; CREATE TRIGGER scan_audit_failure BEFORE INSERT ON uss.audit_logs FOR EACH ROW EXECUTE FUNCTION uss.scan_audit_failure()");assert.equal((await scan(f)).code,'SERVER_ERROR');assert.equal((await attendance(f)).length,0);await pg.exec('DROP TRIGGER scan_audit_failure ON uss.audit_logs; DROP FUNCTION uss.scan_audit_failure()');assert.equal((await scan(f)).code,'CHECK_IN_SUCCESS');});
test('DB errors sanitized',async()=>{const f=await scanFixture();failDb=true;const r=await scan(f);failDb=false;assert.deepEqual(r,{ok:false,code:'SERVER_ERROR'});});
test('fixed window limit enforced and reset on DB clock',async()=>{const f=await scanFixture();process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS='1';try{assert.equal((await scan(f)).code,'CHECK_IN_SUCCESS');const r=await scan(f);assert.equal(r.code,'CHECK_IN_RATE_LIMITED');assert.ok(r.retryAfterSeconds>0);await query("UPDATE uss.check_in_scan_limits SET window_started_at=now()-interval '2 minutes' WHERE actor_account_id=$1 AND event_id=$2",[f.staff.id,f.e.id]);assert.equal((await scan(f)).code,'ALREADY_CHECKED_IN');}finally{delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;}});
test('unknown well-formed token attempts count toward staff/event rate limit',async()=>{const f=await scanFixture();process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS='1';try{const input={eventId:f.e.id,value:'USS-EVENT:1:'+randomBytes(32).toString('base64url')};assert.equal((await scanApi.scanEventPass(input)).code,'PASS_INVALID');assert.equal((await scanApi.scanEventPass(input)).code,'CHECK_IN_RATE_LIMITED');}finally{delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;}});
test('invalid scanner config is lazy and sanitized',async()=>{const f=await scanFixture();process.env.CHECK_IN_RATE_LIMIT_WINDOW_SECONDS='0';try{assert.equal((await scan(f)).code,'CHECK_IN_NOT_CONFIGURED');current=null;assert.equal((await scan(f)).code,'UNAUTHENTICATED');}finally{delete process.env.CHECK_IN_RATE_LIMIT_WINDOW_SECONDS;}});
test('attendance proof/time/actor immutable and no destructive history deletion',async()=>{const f=await scanFixture(),d=good(await scan(f)),g=await scanFixture();await assert.rejects(query('UPDATE uss.check_ins SET event_pass_id=$2 WHERE id=$1',[d.checkIn.id,g.p.id]),e=>e.code==='23514');await assert.rejects(query('UPDATE uss.check_ins SET checked_in_at=now() WHERE id=$1',[d.checkIn.id]),e=>e.code==='23514');await assert.rejects(query('DELETE FROM uss.check_ins WHERE id=$1',[d.checkIn.id]),e=>e.code==='23514');});
test('composite pass relation prevents cross-event contamination',async()=>{const f=await scanFixture(),g=await scanFixture();await assert.rejects(query('INSERT INTO uss.check_ins(registration_id,event_id,event_pass_id) VALUES($1,$2,$3)',[f.r.id,f.e.id,g.p.id]),e=>e.code==='23503');});
test('legacy attendance remains unchanged and repeat response has nullable proof',async()=>{const f=await scanFixture();await query('INSERT INTO uss.check_ins(registration_id,event_id) VALUES($1,$2)',[f.r.id,f.e.id]);const r=await scan(f);assert.equal(r.code,'ALREADY_CHECKED_IN');assert.equal(good(r).checkIn.passId,null);});
test('migration rerun safe and upgrade preserves legacy attendance',async()=>{assert.deepEqual((await migrate(adapter,migrations)).executed,[]);const isolated=new PGlite({extensions:{citext,pgcrypto}}),q=async(t,p=[])=> (await isolated.query(t,p)).rows,ad={query:q,transaction:ss=>isolated.transaction(async tx=>{for(const st of ss)await tx.query(st.text,st.params);})};try{await migrate(ad,migrations.filter(m=>m.version<'011'));const a=(await q("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES($1,'legacy@fixture.invalid') RETURNING id",[randomUUID()]))[0],e=(await q("INSERT INTO uss.events(slug,title,starts_at) VALUES('legacy','Legacy',now()) RETURNING id"))[0],r=(await q('INSERT INTO uss.event_registrations(event_id,account_id) VALUES($1,$2) RETURNING id',[e.id,a.id]))[0],old=(await q('INSERT INTO uss.check_ins(registration_id,event_id) VALUES($1,$2) RETURNING *',[r.id,e.id]))[0];await migrate(ad,migrations);const upgraded=(await q('SELECT * FROM uss.check_ins WHERE id=$1',[old.id]))[0];assert.equal(upgraded.event_pass_id,null);assert.equal(upgraded.id,old.id);assert.equal(new Date(upgraded.checked_in_at).getTime(),new Date(old.checked_in_at).getTime());assert.deepEqual((await migrate(ad,migrations)).executed,[]);}finally{await isolated.close();}});

test('expired credential rejected without attendance',async()=>{const f=await fixture(),id=randomUUID(),value=tokens.passValue(id,f.e.id,f.r.id,'first');await query("INSERT INTO uss.event_passes(id,registration_id,event_id,token_hash,format_version,token_key_id,issued_at,expires_at) VALUES($1,$2,$3,$4,1,'first',now()-interval '2 days',now()-interval '1 day')",[id,f.r.id,f.e.id,tokens.tokenHash(value)]);current=await member('active','admin');assert.equal((await scanApi.scanEventPass({eventId:f.e.id,value})).code,'PASS_EXPIRED');assert.equal((await attendance(f)).length,0);});
test('cancelled/archived/private event rejects even previously valid credential',async()=>{for(const [col,value]of [['status','cancelled'],['visibility','private'],['archived_at',new Date().toISOString()]]){const f=await scanFixture();await query(`UPDATE uss.events SET ${col}=$2 WHERE id=$1`,[f.e.id,value]);assert.equal((await scan(f)).code,'PASS_REVOKED');assert.equal((await attendance(f)).length,0);}});
test('concurrent quota requests cannot bypass operator event rate limit',async()=>{const f=await scanFixture();process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS='1';try{const rr=await Promise.all([scan(f),scan(f)]);assert.deepEqual(rr.map(r=>r.code).sort(),['CHECK_IN_RATE_LIMITED','CHECK_IN_SUCCESS']);assert.equal((await attendance(f)).length,1);}finally{delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;}});
test('runtime may scan but cannot update attendance or delete history',async()=>{const f=await scanFixture();await pg.exec('CREATE ROLE scan_runtime');await pg.exec(readFileSync('database/runtime-grants.sql','utf8').replaceAll(':"app_role"','scan_runtime'));try{await pg.exec('SET ROLE scan_runtime');const d=good(await scan(f));await assert.rejects(query("UPDATE uss.check_ins SET checkpoint='changed' WHERE id=$1",[d.checkIn.id]),e=>e.code==='42501');await assert.rejects(query('DELETE FROM uss.check_ins WHERE id=$1',[d.checkIn.id]),e=>e.code==='42501');}finally{await pg.exec('RESET ROLE');}});
test('rate limits do not expose tokens and isolate distinct staff',async()=>{const f=await scanFixture();process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS='1';try{good(await scan(f));current=await member('active','admin');assert.equal((await scan(f)).code,'ALREADY_CHECKED_IN');const rows=await query('SELECT * FROM uss.check_in_scan_limits WHERE event_id=$1',[f.e.id]);assert.equal(rows.length,2);assert.ok(!JSON.stringify(rows).includes(f.p.barcode.value));}finally{delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;}});

// --- Member Card / USS ID check-in (docs/investigations/scanner-member-card.md). Walk-in is not enabled. ---
async function cardFixture(status='confirmed'){const f=await fixture(status);await query("UPDATE uss.events SET checkin_enabled=true,checkin_opens_at=now()-interval '1 hour',checkin_closes_at=now()+interval '1 day' WHERE id=$1",[f.e.id]);const staff=await member('active','admin');current=staff;const a=(await query('SELECT barcode_value,member_number::text AS n FROM uss.accounts WHERE id=$1',[f.owner.id]))[0];return{...f,staff,card:a.barcode_value,num:a.n};}
const cardScan=(f,value)=>scanApi.scanEventPass({eventId:f.e.id,value});
const passesOf=f=>query('SELECT * FROM uss.event_passes WHERE registration_id=$1',[f.r.id]);
const issuedAudits=f=>query("SELECT * FROM uss.audit_logs WHERE action='event_pass.issued' AND change_summary->>'registrationId'=$1",[f.r.id]);
const checkInAudits=f=>query("SELECT * FROM uss.audit_logs WHERE action='check_in.created' AND change_summary->>'registrationId'=$1",[f.r.id]);
test('member card checks in a confirmed registration and reuses its existing pass',async()=>{const f=await scanFixture(),card=(await query('SELECT barcode_value FROM uss.accounts WHERE id=$1',[f.owner.id]))[0].barcode_value;const r=await cardScan(f,card);assert.equal(r.code,'CHECK_IN_SUCCESS');const d=good(r);assert.equal(d.checkIn.passId,f.p.id);assert.equal(d.event.id,f.e.id);assert.equal((await attendance(f)).length,1);assert.equal((await passesOf(f)).length,1);assert.equal((await issuedAudits(f)).length,1,'only the original issue');assert.equal((await checkInAudits(f)).length,1);const raw=JSON.stringify(r);for(const secret of [f.owner.email,card,f.p.barcode.value])assert.ok(!raw.includes(secret));});
test('manual USS ID (any case, dash and leading zeros optional) resolves the same registration',async()=>{for(const form of [n=>'USS-'+n.padStart(6,'0'),n=>'uss'+n,n=>' uss-'+n.padStart(9,'0')+' ']){const f=await cardFixture();const r=await cardScan(f,form(f.num));assert.equal(r.code,'CHECK_IN_SUCCESS',form(f.num));assert.equal((await attendance(f)).length,1);}});
test('missing pass is issued by the staff actor inside the same check-in, once',async()=>{const f=await cardFixture();assert.equal((await passesOf(f)).length,0);const d=good(await cardScan(f,f.card));const [p]=await passesOf(f);assert.equal(d.checkIn.passId,p.id);assert.equal(p.status,'active');const issued=await issuedAudits(f);assert.equal(issued.length,1);assert.equal(issued[0].actor_account_id,f.staff.id);assert.equal(issued[0].change_summary.initiator,'admin');assert.equal((await cardScan(f,f.card)).code,'ALREADY_CHECKED_IN');assert.equal((await passesOf(f)).length,1);assert.equal((await issuedAudits(f)).length,1);assert.equal((await checkInAudits(f)).length,1);});
test('a refused scan never issues a pass (rate limit, window, disabled, not confirmed)',async()=>{
 const f=await cardFixture();process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS='1';try{assert.equal((await cardScan(f,'USS-'+randomUUID().toUpperCase())).code,'MEMBER_NOT_FOUND');const r=await cardScan(f,f.card);assert.equal(r.code,'CHECK_IN_RATE_LIMITED');assert.ok(r.retryAfterSeconds>0);}finally{delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;}assert.equal((await passesOf(f)).length,0);
 for(const [sqlText,code] of [["UPDATE uss.events SET checkin_opens_at=now()+interval '1 hour' WHERE id=$1",'CHECK_IN_NOT_OPEN'],["UPDATE uss.events SET checkin_enabled=false WHERE id=$1",'CHECK_IN_DISABLED']]){const g=await cardFixture();await query(sqlText,[g.e.id]);assert.equal((await cardScan(g,g.card)).code,code);assert.equal((await passesOf(g)).length,0);assert.equal((await attendance(g)).length,0);}
 for(const [status,code] of [['waitlisted','REGISTRATION_NOT_CONFIRMED'],['cancelled','REGISTRATION_CANCELLED']]){const g=await cardFixture(status);const r=await cardScan(g,g.card);assert.equal(r.code,code);assert.ok(!('data' in r));assert.equal((await passesOf(g)).length,0);}});
test('member without a registration for this run is not registered; unknown card or ID is not found; nothing disclosed',async()=>{const f=await cardFixture(),other=await member();current=f.staff;const card=(await query('SELECT barcode_value FROM uss.accounts WHERE id=$1',[other.id]))[0].barcode_value;const r=await cardScan(f,card);assert.equal(r.code,'NOT_REGISTERED_FOR_EVENT');assert.ok(!('data' in r));assert.equal((await query('SELECT count(*)::int n FROM uss.event_registrations WHERE account_id=$1',[other.id]))[0].n,0,'no walk-in registration');for(const value of ['USS-'+randomUUID().toUpperCase(),'USS-9223372036854775807'])assert.deepEqual(await cardScan(f,value),{ok:false,code:'MEMBER_NOT_FOUND'});assert.equal((await cardScan(f,'USS-9223372036854775808')).code,'MEMBER_BARCODE_INVALID');});
test('ineligible member, incomplete profile without a pass, and non-staff are refused without side effects',async()=>{const f=await cardFixture();await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1",[f.owner.id]);assert.equal((await cardScan(f,f.card)).code,'ACCOUNT_INELIGIBLE');const g=await cardFixture();await query('UPDATE uss.member_profiles SET full_name=NULL WHERE account_id=$1',[g.owner.id]);assert.equal((await cardScan(g,g.card)).code,'PROFILE_INCOMPLETE');assert.equal((await passesOf(g)).length,0);const h=await cardFixture();current=h.owner;const r=await cardScan(h,h.card);assert.equal(r.code,'FORBIDDEN');assert.ok(!('data' in r));for(const x of [f,g,h])assert.equal((await attendance(x)).length,0);});
test('missing signing configuration fails closed for a member without a pass',async()=>{const f=await cardFixture(),keys=process.env.EVENT_PASS_TOKEN_KEYS;delete process.env.EVENT_PASS_TOKEN_KEYS;try{assert.equal((await cardScan(f,f.card)).code,'CHECK_IN_NOT_CONFIGURED');}finally{process.env.EVENT_PASS_TOKEN_KEYS=keys;}assert.equal((await passesOf(f)).length,0);assert.equal((await attendance(f)).length,0);assert.equal((await cardScan(f,f.card)).code,'CHECK_IN_SUCCESS');});
test('card, USS ID and legacy pass converge on one attendance under concurrency',async()=>{const f=await scanFixture(),a=(await query('SELECT barcode_value,member_number::text AS n FROM uss.accounts WHERE id=$1',[f.owner.id]))[0];const rr=await Promise.all([cardScan(f,a.barcode_value),cardScan(f,'USS-'+a.n),scan(f)]);assert.deepEqual(rr.map(r=>r.code).sort(),['ALREADY_CHECKED_IN','ALREADY_CHECKED_IN','CHECK_IN_SUCCESS']);assert.equal((await attendance(f)).length,1);assert.equal((await checkInAudits(f)).length,1);const g=await cardFixture();const rs=await Promise.all([cardScan(g,g.card),cardScan(g,g.card)]);assert.deepEqual(rs.map(r=>r.code).sort(),['ALREADY_CHECKED_IN','CHECK_IN_SUCCESS']);assert.equal((await passesOf(g)).length,1,'concurrent first scans issue one pass');});
test('post-lock cancellation and role removal stop a card scan before any pass or attendance',async()=>{const f=await cardFixture();race=tx=>tx.query("UPDATE uss.event_registrations SET status='cancelled',cancelled_at=now() WHERE id=$1",[f.r.id]);assert.equal((await cardScan(f,f.card)).code,'REGISTRATION_CANCELLED');const g=await cardFixture();race=tx=>tx.query('DELETE FROM uss.account_roles WHERE account_id=$1',[g.staff.id]);assert.equal((await cardScan(g,g.card)).code,'FORBIDDEN');for(const x of [f,g]){assert.equal((await passesOf(x)).length,0);assert.equal((await attendance(x)).length,0);}});
test('browser cannot supply identity or registration for a card scan',async()=>{const f=await cardFixture();for(const extra of [{accountId:f.owner.id},{registrationId:f.r.id},{memberNumber:f.num}])assert.equal((await scanApi.scanEventPass({eventId:f.e.id,value:f.card,...extra})).code,'PASS_INVALID');assert.equal((await attendance(f)).length,0);});
test('runtime role can run a card check-in that issues the missing pass',async()=>{const f=await cardFixture();await pg.exec('CREATE ROLE card_runtime');await pg.exec(readFileSync('database/runtime-grants.sql','utf8').replaceAll(':"app_role"','card_runtime'));try{await pg.exec('SET ROLE card_runtime');assert.equal((await cardScan(f,f.card)).code,'CHECK_IN_SUCCESS');}finally{await pg.exec('RESET ROLE');}assert.equal((await passesOf(f)).length,1);});
// --- Walk-ins (migration 033): per-event "Allow walk-ins", default off; capacity enforced; audited; no email. ---
const walkIn=(f,value)=>scanApi.addWalkInScan({eventId:f.e.id,value});
async function walkInFixture({allow=true,capacity=null}={}){const f=await cardFixture();await query('UPDATE uss.events SET allow_walk_ins=$2,capacity=$3 WHERE id=$1',[f.e.id,allow,capacity]);const guest=await member();current=f.staff;const card=(await query('SELECT barcode_value FROM uss.accounts WHERE id=$1',[guest.id]))[0].barcode_value;return {...f,guest,guestCard:card};}
const regsOf=(f,id)=>query('SELECT * FROM uss.event_registrations WHERE event_id=$1 AND account_id=$2',[f.e.id,id]);
test('walk-ins are off by default: no offer, the command refuses and nothing is written',async()=>{const f=await cardFixture(),guest=await member();current=f.staff;const card=(await query('SELECT barcode_value FROM uss.accounts WHERE id=$1',[guest.id]))[0].barcode_value;
 assert.equal((await query('SELECT allow_walk_ins FROM uss.events WHERE id=$1',[f.e.id]))[0].allow_walk_ins,false);
 const r=await cardScan(f,card);assert.equal(r.code,'NOT_REGISTERED_FOR_EVENT');assert.equal(r.walkInOffered,false);
 assert.deepEqual(await walkIn({e:f.e},card),{ok:false,code:'WALK_INS_OFF'});assert.equal((await regsOf(f,guest.id)).length,0);});
test('walk-in adds one confirmed walk_in registration, checks in, audits the staff member and sends no email',async()=>{const f=await walkInFixture();
 const offer=await cardScan(f,f.guestCard);assert.equal(offer.code,'NOT_REGISTERED_FOR_EVENT');assert.equal(offer.walkInOffered,true);
 const r=await walkIn(f,f.guestCard);assert.equal(r.code,'CHECK_IN_SUCCESS',JSON.stringify(r));
 const [reg]=await regsOf(f,f.guest.id);assert.equal(reg.status,'confirmed');assert.equal(reg.source,'walk_in');
 const audit=await query("SELECT * FROM uss.audit_logs WHERE action='registration.walk_in_added' AND entity_id=$1",[reg.id]);assert.equal(audit.length,1);assert.equal(audit[0].actor_account_id,f.staff.id);assert.deepEqual(audit[0].change_summary,{eventId:f.e.id,source:'walk_in'});
 assert.equal((await query('SELECT count(*)::int n FROM uss.check_ins WHERE registration_id=$1',[reg.id]))[0].n,1);
 assert.equal((await query('SELECT count(*)::int n FROM uss.notification_deliveries WHERE registration_id=$1',[reg.id]))[0].n,0,'no walk-in email');
 // A repeated tap (or a retry after a lost response) is safe: same registration, same attendance.
 const again=await walkIn(f,f.guestCard);assert.equal(again.code,'ALREADY_CHECKED_IN');assert.equal((await regsOf(f,f.guest.id)).length,1);
 assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE action='registration.walk_in_added' AND entity_id=$1",[reg.id]))[0].n,1);});
test('a full run offers no walk-in and the command refuses without overbooking',async()=>{const f=await walkInFixture({capacity:1});
 assert.equal((await cardScan(f,f.guestCard)).walkInOffered,false);assert.deepEqual(await walkIn(f,f.guestCard),{ok:false,code:'EVENT_FULL'});assert.equal((await regsOf(f,f.guest.id)).length,0);});
test('two staff adding walk-ins for the last place: one is added, the other is told the run is full',async()=>{const f=await walkInFixture({capacity:2}),other=await member();current=f.staff;const card=(await query('SELECT barcode_value FROM uss.accounts WHERE id=$1',[other.id]))[0].barcode_value;
 const rr=await Promise.all([walkIn(f,f.guestCard),walkIn(f,card)]);assert.deepEqual(rr.map(r=>r.code).sort(),['CHECK_IN_SUCCESS','EVENT_FULL']);
 assert.equal((await query("SELECT count(*)::int n FROM uss.event_registrations WHERE event_id=$1 AND status='confirmed'",[f.e.id]))[0].n,2);});
test('walk-in refuses closed check-in, incomplete profile, an existing cancelled registration and non-staff',async()=>{
 const a=await walkInFixture();await query("UPDATE uss.events SET checkin_opens_at=now()-interval '2 hours',checkin_closes_at=now()-interval '1 hour' WHERE id=$1",[a.e.id]);assert.equal((await walkIn(a,a.guestCard)).code,'CHECK_IN_CLOSED');assert.equal((await regsOf(a,a.guest.id)).length,0);
 const b=await walkInFixture();await query('UPDATE uss.member_profiles SET full_name=NULL WHERE account_id=$1',[b.guest.id]);assert.equal((await walkIn(b,b.guestCard)).code,'PROFILE_INCOMPLETE');assert.equal((await regsOf(b,b.guest.id)).length,0);
 const c=await walkInFixture();await query("INSERT INTO uss.event_registrations(event_id,account_id,status,cancelled_at) VALUES($1,$2,'cancelled',now())",[c.e.id,c.guest.id]);assert.equal((await walkIn(c,c.guestCard)).code,'REGISTRATION_CANCELLED','no silent reactivation');assert.equal((await regsOf(c,c.guest.id))[0].status,'cancelled');
 const d=await walkInFixture();current=d.owner;assert.equal((await walkIn(d,d.guestCard)).code,'FORBIDDEN');current=null;assert.equal((await walkIn(d,d.guestCard)).code,'UNAUTHENTICATED');assert.equal((await regsOf(d,d.guest.id)).length,0);
 const e=await walkInFixture();assert.equal((await walkIn(e,'USS-'+randomUUID().toUpperCase())).code,'MEMBER_NOT_FOUND');assert.equal((await walkIn(e,'<script>')).code,'MEMBER_BARCODE_INVALID');});
test('walk-ins switched off after the offer are refused under lock',async()=>{const f=await walkInFixture();race=tx=>tx.query('UPDATE uss.events SET allow_walk_ins=false WHERE id=$1',[f.e.id]);assert.deepEqual(await walkIn(f,f.guestCard),{ok:false,code:'WALK_INS_OFF'});assert.equal((await regsOf(f,f.guest.id)).length,0);});
test('a walk-in registration stays saved if the window closes after admission', async () => {
 const f = await walkInFixture({ capacity: 2 });
 afterAdmission = () => query("UPDATE uss.events SET checkin_opens_at=now()-interval '2 hours',checkin_closes_at=now()-interval '1 hour' WHERE id=$1", [f.e.id]);
 assert.deepEqual(await walkIn(f, f.guestCard), { ok: false, code: 'CHECK_IN_CLOSED', walkInSaved: true });
 const [saved] = await regsOf(f, f.guest.id);
 assert.equal(saved.status, 'confirmed');
 assert.equal(saved.source, 'walk_in');
 assert.equal((await query('SELECT * FROM uss.check_ins WHERE registration_id=$1', [saved.id])).length, 0);
 const check = () => scanApi.readCheckInStatus({ eventId: f.e.id, value: f.guestCard });
 assert.deepEqual((await check()).attendance, { state: 'not_checked_in', retryAllowed: false });

 await query("UPDATE uss.events SET checkin_closes_at=now()+interval '1 hour' WHERE id=$1", [f.e.id]);
 assert.deepEqual((await check()).attendance, { state: 'not_checked_in', retryAllowed: true });
 const retry = good(await cardScan(f, f.guestCard));
 assert.equal(retry.registration.id, saved.id);
 assert.equal((await regsOf(f, f.guest.id)).length, 1);
 assert.equal((await query('SELECT * FROM uss.check_ins WHERE registration_id=$1', [saved.id])).length, 1);
});

test('revoking staff access after walk-in admission prevents attendance and subsequent status lookup', async () => {
 const f = await walkInFixture();
 afterAdmission = () => query('DELETE FROM uss.account_roles WHERE account_id=$1', [f.staff.id]);
 assert.deepEqual(await walkIn(f, f.guestCard), { ok: false, code: 'FORBIDDEN', walkInSaved: true });
 const [saved] = await regsOf(f, f.guest.id);
 assert.equal(saved.status, 'confirmed');
 assert.equal((await query('SELECT * FROM uss.check_ins WHERE registration_id=$1', [saved.id])).length, 0);
 assert.deepEqual(await scanApi.readCheckInStatus({ eventId: f.e.id, value: f.guestCard }), { ok: false, code: 'FORBIDDEN' });
});

test('a missing signing key or an exhausted scan allowance blocks admission before taking the place', async () => {
 const f = await walkInFixture();
 const keys = process.env.EVENT_PASS_TOKEN_KEYS;
 delete process.env.EVENT_PASS_TOKEN_KEYS;
 try {
  assert.deepEqual(await walkIn(f, f.guestCard), { ok: false, code: 'CHECK_IN_NOT_CONFIGURED' });
  assert.equal((await regsOf(f, f.guest.id)).length, 0);
 } finally {
  process.env.EVENT_PASS_TOKEN_KEYS = keys;
 }
 process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS = '1';
 try {
  const blocked = await walkIn(f, f.guestCard);
  assert.equal(blocked.code, 'CHECK_IN_RATE_LIMITED');
  assert.ok(blocked.retryAfterSeconds > 0);
  assert.equal((await regsOf(f, f.guest.id)).length, 0);
  const g = await walkInFixture();
  assert.equal((await walkIn(g, g.guestCard)).code, 'CHECK_IN_SUCCESS', 'admission and completion spend one attempt together');
 } finally {
  delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;
 }
});

test('status after a lost reply observes a committed walk-in without adding records', async () => {
 const f = await walkInFixture();
 afterAdmission = () => { throw new Error('Synthetic lost reply after registration commit'); };
 assert.deepEqual(await walkIn(f, f.guestCard), { ok: false, code: 'SERVER_ERROR' });
 const [saved] = await regsOf(f, f.guest.id);
 const read = async () => (await scanApi.readCheckInStatus({ eventId: f.e.id, value: f.guestCard })).attendance;
 assert.deepEqual(await read(), { state: 'not_checked_in', retryAllowed: true });
 assert.equal((await query('SELECT * FROM uss.check_ins WHERE registration_id=$1', [saved.id])).length, 0);
 const recorded = good(await cardScan(f, f.guestCard));
 assert.deepEqual(await read(), { state: 'checked_in', checkedInAt: recorded.checkIn.checkedInAt });
 assert.equal((await regsOf(f, f.guest.id)).length, 1);
 assert.equal((await query('SELECT * FROM uss.check_ins WHERE registration_id=$1', [saved.id])).length, 1);
});

test('concurrent RSVP and walk-in attempt share one final confirmed place', async () => {
 const f = await walkInFixture({ capacity: 2 });
 const applicant = await member();
 const [rsvp, admission] = await Promise.all([
  actors.run(applicant, () => registrations.registerCurrentAccountForEvent({ eventId: f.e.id })),
  actors.run(f.staff, () => walkIn(f, f.guestCard)),
 ]);
 assert.notEqual(rsvp.ok, admission.ok, JSON.stringify({ rsvp, admission }));
 assert.equal((await query("SELECT count(*)::int n FROM uss.event_registrations WHERE event_id=$1 AND status='confirmed'", [f.e.id]))[0].n, 2);
 assert.match(traces.findLast(tx => tx.at(-1).text.includes("'registration.walk_in_added'"))[3].text, /FROM uss.events WHERE id=\$1 FOR UPDATE/);
});

async function crewFixture() {
 const f = await cardFixture();
 const crew = await member('active','event_crew');
 const root = await member('active','super_admin');
 const assign = (operation='grant',version=0) => actors.run(root, () => crewApi.saveEventCrewAssignment({
  accountId:crew.id,eventId:f.e.id,operation,version,reason:'Synthetic event staffing',
  expiresAt:operation==='grant' ? new Date(Date.now()+3600000).toISOString() : null,
 }));
 const credential = {eventId:f.e.id,value:f.card};
 return {...f,crew,root,assign,credential};
}

test('crew sees only live assigned runs and exact registered participants, without contacts or a write', async () => {
 const f = await crewFixture(), other = await cardFixture();
 await actors.run(f.crew, async () => {
  assert.deepEqual(good(await crewApi.listAssignedCheckInRuns()).items,[]);
  assert.equal((await crewApi.readAssignedCheckInRun(f.e.id)).code,'FORBIDDEN');
  assert.equal((await scanApi.scanEventPass(f.credential)).code,'FORBIDDEN');
  assert.equal((await scanApi.addWalkInScan(f.credential)).code,'FORBIDDEN');
  assert.equal((await registrations.getEventParticipants({eventId:f.e.id})).code,'INSUFFICIENT_PERMISSION');
  assert.equal((await registrations.exportEventParticipantsCsv({eventId:f.e.id})).code,'INSUFFICIENT_PERMISSION');
 });
 assert.equal(good(await f.assign()).version,1);
 await actors.run(f.crew, async () => {
  assert.deepEqual(good(await crewApi.listAssignedCheckInRuns()).items.map(run=>run.id),[f.e.id]);
  assert.equal((await crewApi.listAssignedCheckInRuns(other.e.id)).code,'EVENT_VALIDATION_ERROR');
  assert.equal((await crewApi.readAssignedCheckInRun(other.e.id)).code,'FORBIDDEN');
  assert.equal((await crewApi.lookupAssignedParticipant({eventId:f.e.id,value:other.card})).code,'NOT_REGISTERED_FOR_EVENT');
  assert.equal((await crewApi.lookupAssignedParticipant({eventId:other.e.id,value:other.card})).code,'FORBIDDEN');
  const participant=good(await crewApi.lookupAssignedParticipant(f.credential));
  assert.equal(participant.registrationStatus,'confirmed');
  assert.equal(participant.checkedInAt,null);
  assert.equal(participant.eligible,true);
  assert.deepEqual(Object.keys(participant).sort(),['checkedInAt','corrected','eligible','memberId','name','photo','registrationId','registrationStatus']);
  assert.equal((await query('SELECT count(*)::int n FROM uss.check_ins WHERE event_id=$1',[f.e.id]))[0].n,0);
  assert.equal((await query('SELECT count(*)::int n FROM uss.event_passes WHERE event_id=$1',[f.e.id]))[0].n,0);
 });
});

test('crew confirmation needs a matching registration and converges under concurrent attempts', async () => {
 const f=await crewFixture();
 assert.equal(good(await f.assign()).version,1);
 await actors.run(f.crew, async () => {
  assert.equal((await crewApi.confirmAssignedAttendance(f.credential,randomUUID())).code,'NOT_REGISTERED_FOR_EVENT');
  const typed={eventId:f.e.id,value:'USS-'+f.num};
  const match=good(await crewApi.lookupAssignedParticipant(typed));
  const [first,second]=await Promise.all([crewApi.confirmAssignedAttendance(typed,match.registrationId),crewApi.confirmAssignedAttendance(typed,match.registrationId)]);
  assert.ok(good(first).checkedInAt);
  assert.equal(good(first).checkedInAt,good(second).checkedInAt);
  await query('UPDATE uss.events SET checkin_enabled=false WHERE id=$1',[f.e.id]);
  assert.deepEqual(good(await crewApi.readAssignedAttendance(typed)),{checkedInAt:good(first).checkedInAt,eligible:false,corrected:false});
  assert.equal((await crewApi.confirmAssignedAttendance(typed,match.registrationId)).code,'CHECK_IN_CLOSED');
 });
 const [record]=await attendance(f);
 assert.equal(record.crew_credential,'uss_id');
 assert.equal(record.event_pass_id,null);
 assert.equal(record.checked_in_by,f.crew.id);
 assert.equal((await attendance(f)).length,1);
 assert.equal((await checkInAudits(f)).length,1);
 assert.equal((await passesOf(f)).length,0);
 await assert.rejects(query("UPDATE uss.check_ins SET crew_credential='member_card' WHERE id=$1",[record.id]),{code:'23514'});
});

test('expired, revoked and removed crew assignments fail on current session, and a role regrant does not restore the run', async () => {
 const f=await crewFixture();
 assert.equal(good(await f.assign()).version,1);
 assert.equal((await f.assign('revoke',0)).code,'CREW_ASSIGNMENT_CONFLICT');
 assert.equal(good(await f.assign('revoke',1)).version,2);
 assert.equal(await actors.run(f.crew,async ()=>(await crewApi.readAssignedCheckInRun(f.e.id)).code),'FORBIDDEN');
 assert.equal(good(await f.assign('grant',2)).version,3);
 await query("UPDATE uss.event_crew_assignments SET granted_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE event_id=$1 AND account_id=$2",[f.e.id,f.crew.id]);
 assert.equal(await actors.run(f.crew,async ()=>(await crewApi.readAssignedCheckInRun(f.e.id)).code),'FORBIDDEN');
 assert.equal(good(await f.assign('grant',3)).version,4);
 const [account]=await query('SELECT version FROM uss.accounts WHERE id=$1',[f.crew.id]);
 assert.equal((await query("SELECT code FROM uss.manage_role($1,$2,'revoke','event_crew',$3,'Synthetic role removal')",[f.root.id,f.crew.id,account.version]))[0].code,'OK');
 assert.equal((await query("SELECT code FROM uss.manage_role($1,$2,'grant','event_crew',$3,'Synthetic role regrant')",[f.root.id,f.crew.id,account.version+1]))[0].code,'OK');
 const assignment=good(await actors.run(f.root,()=>crewApi.readEventCrewAssignment(f.crew.id,f.e.id)));
 assert.equal(assignment.version,5);
 assert.equal(assignment.active,false);
 assert.equal(await actors.run(f.crew,async ()=>(await crewApi.confirmAssignedAttendance(f.credential,f.r.id)).code),'FORBIDDEN');
 assert.equal((await attendance(f)).length,0);
});

test('crew confirmation rechecks access, registration and eligibility after locks', async () => {
 for (const [condition,code] of [
  ["UPDATE uss.event_crew_assignments SET revoked_at=clock_timestamp() WHERE event_id=$1",'FORBIDDEN'],
  ["UPDATE uss.event_registrations SET status='cancelled',cancelled_at=now() WHERE event_id=$1",'REGISTRATION_NOT_CONFIRMED'],
  ["UPDATE uss.events SET checkin_enabled=false WHERE id=$1",'CHECK_IN_CLOSED'],
 ]) {
  const f=await crewFixture();
  assert.ok((await f.assign()).ok);
  race=tx=>tx.query(condition,[f.e.id]);
  assert.equal(await actors.run(f.crew,async ()=>(await crewApi.confirmAssignedAttendance(f.credential,f.r.id)).code),code);
  assert.deepEqual(await attendance(f),[]);
 }
});

test('runtime can operate crew assignment routines but cannot directly grant or edit assignments', async () => {
 const f=await crewFixture();
 await pg.exec('CREATE ROLE event_crew_runtime');
 await pg.exec(readFileSync('database/runtime-grants.sql','utf8').replaceAll(':"app_role"','event_crew_runtime'));
 await pg.exec('SET ROLE event_crew_runtime');
 try {
  assert.equal(await actors.run(f.crew,async ()=>(await crewApi.readEventCrewAssignment(f.crew.id,f.e.id)).code),'INSUFFICIENT_PERMISSION');
  assert.equal((await query("SELECT code FROM uss.manage_event_crew_assignment($1,$2,$3,'grant',0,now()+interval '1 hour','Synthetic staffing')",[f.staff.id,f.crew.id,f.e.id]))[0].code,'CREW_ASSIGNMENT_FORBIDDEN');
  assert.equal(good(await f.assign()).version,1);
  await assert.rejects(query("UPDATE uss.event_crew_assignments SET expires_at=now()+interval '1 day' WHERE event_id=$1",[f.e.id]),{code:'42501'});
  const outcome=await actors.run(f.crew,()=>crewApi.confirmAssignedAttendance(f.credential,f.r.id));
  assert.ok(good(outcome).checkedInAt);
 } finally {
  await pg.exec('RESET ROLE');
 }
});

test('035 upgrades 034 without reclassifying legacy attendance or assigning any account', async () => {
 const local = new PGlite({extensions:{citext,pgcrypto}});
 try {
  const q = async (text,params=[]) => (await local.query(text,params)).rows;
  const runner = {query:q,transaction:s=>local.transaction(async tx=>{for(const item of s)await tx.query(item.text,item.params);})};
  await migrate(runner,migrations.filter(m=>m.version<'035'));
  const [account]=await q("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES('isolated-legacy-crew','legacy@example.test') RETURNING id");
  const [event]=await q("INSERT INTO uss.events(slug,title,starts_at) VALUES('isolated-legacy-run','Synthetic legacy run',now()) RETURNING id");
  const [registration]=await q("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING id",[event.id,account.id]);
  const [previous]=await q("INSERT INTO uss.check_ins(event_id,registration_id,checked_in_by) VALUES($1,$2,$3) RETURNING id,checked_in_at",
    [event.id,registration.id,account.id]);
  assert.deepEqual((await migrate(runner,migrations.filter(m=>m.version<='035'))).executed,['035_event_crew_assignments.sql']);
  const [retained]=await q('SELECT id,checked_in_at,event_pass_id,crew_credential FROM uss.check_ins WHERE id=$1',[previous.id]);
  assert.deepEqual(retained,{...previous,event_pass_id:null,crew_credential:null});
  assert.deepEqual(await q('SELECT * FROM uss.event_crew_assignments'),[]);
  assert.deepEqual(await q("SELECT ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id WHERE r.code='event_crew'"),[]);
  assert.deepEqual((await migrate(runner,migrations.filter(m=>m.version<='035'))).executed,[]);
 } finally {
  await local.close();
 }
});

test('runtime role can add a walk-in',async()=>{const f=await walkInFixture();await pg.exec('CREATE ROLE walkin_runtime');await pg.exec(readFileSync('database/runtime-grants.sql','utf8').replaceAll(':"app_role"','walkin_runtime'));try{await pg.exec('SET ROLE walkin_runtime');assert.equal((await walkIn(f,f.guestCard)).code,'CHECK_IN_SUCCESS');assert.equal((await scanApi.readCheckInStatus({eventId:f.e.id,value:f.guestCard})).attendance?.state,'checked_in');}finally{await pg.exec('RESET ROLE');}});

test("036 upgrades 035 additively: existing attendance stays attended and unvoided", async () => {
  const local = new PGlite({ extensions: { citext, pgcrypto } });
  try {
    const q = async (text, params = []) => (await local.query(text, params)).rows;
    const runner = { query: q, transaction: s => local.transaction(async tx => { for (const item of s) await tx.query(item.text, item.params); }) };
    await migrate(runner, migrations.filter(m => m.version < "036"));
    const [account] = await q("INSERT INTO uss.accounts(auth_provider_user_id,email) VALUES('isolated-036','legacy036@example.test') RETURNING id");
    const [event] = await q("INSERT INTO uss.events(slug,title,starts_at) VALUES('isolated-036-run','Synthetic 036 run',now()) RETURNING id");
    const [registration] = await q("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING id", [event.id, account.id]);
    const [previous] = await q("INSERT INTO uss.check_ins(event_id,registration_id,checked_in_by) VALUES($1,$2,$3) RETURNING id,checked_in_at", [event.id, registration.id, account.id]);
    assert.deepEqual((await migrate(runner, migrations.filter(m => m.version <= "036"))).executed, ["036_attendance_corrections_crew_retention.sql"]);
    const [row] = await q("SELECT checked_in_at,voided_at,voided_by,void_correction_id FROM uss.check_ins WHERE id=$1", [previous.id]);
    assert.equal(+row.checked_in_at, +previous.checked_in_at);
    assert.deepEqual([row.voided_at, row.voided_by, row.void_correction_id], [null, null, null]);
    assert.equal((await q("SELECT count(*)::int n FROM uss.check_in_corrections"))[0].n, 0);
  } finally { await local.close(); }
});

test('036: a voided check-in shows as corrected to crew and is never re-admitted', async () => {
 const f=await crewFixture();
 assert.equal(good(await f.assign()).version,1);
 const typed={eventId:f.e.id,value:'USS-'+f.num};
 const match=await actors.run(f.crew, async () => good(await crewApi.lookupAssignedParticipant(typed)));
 const first=await actors.run(f.crew, () => crewApi.confirmAssignedAttendance(typed,match.registrationId));
 assert.ok(good(first).checkedInAt);
 const [fix]=await query("SELECT * FROM uss.correct_attendance($1,$2,$3,'void','Wrong member scanned at the start line',NULL)",[f.root.id,f.e.id,match.registrationId]);
 assert.equal(fix.code,'OK');
 await actors.run(f.crew, async () => {
  const again=good(await crewApi.lookupAssignedParticipant(typed));
  assert.deepEqual([again.checkedInAt,again.eligible,again.corrected],[null,false,true]);
  assert.deepEqual(good(await crewApi.readAssignedAttendance(typed)),{checkedInAt:null,eligible:false,corrected:true});
  assert.equal((await crewApi.confirmAssignedAttendance(typed,match.registrationId)).code,'ATTENDANCE_CORRECTED');
 });
 const [row]=await query('SELECT count(*)::int n, bool_and(voided_at IS NOT NULL) voided FROM uss.check_ins WHERE registration_id=$1',[match.registrationId]);
 assert.deepEqual([row.n,row.voided],[1,true]);
});

test('036: admin scan of a voided check-in reports a correction, re-admits nobody and status says corrected', async () => {
 const f=await cardFixture();current=f.staff;
 assert.equal((await cardScan(f,f.card)).code,'CHECK_IN_SUCCESS');
 const root=await member('active','super_admin');
 const [fix]=await query("SELECT * FROM uss.correct_attendance($1,$2,$3,'void','Did not start; scanned by mistake',NULL)",[root.id,f.e.id,f.r.id]);
 assert.equal(fix.code,'OK');
 current=f.staff;
 const again=await cardScan(f,f.card);
 assert.equal(again.code,'ATTENDANCE_CORRECTED');
 assert.equal(again.ok,false);
 const status=await scanApi.readCheckInStatus({eventId:f.e.id,value:f.card});
 assert.deepEqual(status.ok && status.attendance,{state:'corrected'});
 const rows=await query('SELECT voided_at IS NOT NULL voided FROM uss.check_ins WHERE registration_id=$1',[f.r.id]);
 assert.deepEqual(rows.map(r=>r.voided),[true]);
});

test('036 step 3: only super admins correct attendance; void, restore and paper entry are audited and readable', async () => {
 const f=await cardFixture();
 const root=await member('active','super_admin');
 // An admin with events.manage but not super admin cannot read or write corrections.
 current=f.staff;
 assert.equal((await actors.run(f.staff, () => correctionApi.readAttendanceCorrections({eventId:f.e.id}))).code,'FORBIDDEN');
 const base={eventId:f.e.id,registrationId:f.r.id,reason:'offline - recorded manually by crew',attendedAt:null};
 assert.equal((await actors.run(f.staff, () => correctionApi.saveAttendanceCorrection({...base,operation:'attend'}))).code,'CORRECTION_FORBIDDEN');
 current=root;
 await actors.run(root, async () => {
  assert.equal(await correctionApi.canCorrectAttendance(),true);
  assert.equal((await correctionApi.saveAttendanceCorrection({...base,operation:'attend',extra:1})).code,'CORRECTION_INVALID');
  const future=new Date(Date.now()+3600e3).toISOString();
  assert.equal((await correctionApi.saveAttendanceCorrection({...base,operation:'attend',attendedAt:future})).code,'CORRECTION_TIME_OUTSIDE_WINDOW');
  const reported=new Date(Date.now()-20*60e3).toISOString();
  assert.equal((await correctionApi.saveAttendanceCorrection({...base,operation:'attend',attendedAt:reported})).ok,true);
  let view=(await correctionApi.readAttendanceCorrections({eventId:f.e.id,value:f.card})).data;
  assert.deepEqual([view.participant.state,view.participant.timeSource,Date.parse(view.participant.checkedInAt)],['attended','reported',Date.parse(reported)]);
  assert.equal((await correctionApi.saveAttendanceCorrection({...base,operation:'void',reason:'Wrong member scanned'})).ok,true);
  assert.equal((await correctionApi.readAttendanceCorrections({eventId:f.e.id,value:f.card})).data.participant.state,'corrected');
  assert.equal((await correctionApi.saveAttendanceCorrection({...base,operation:'attend',reason:'Restored after review'})).ok,true);
  view=(await correctionApi.readAttendanceCorrections({eventId:f.e.id,value:f.card})).data;
  assert.equal(view.participant.state,'attended');
  assert.deepEqual(view.history.map(h=>[h.operation,h.attendedBefore,h.attendedAfter]),[['attend',false,true],['void',true,false],['attend',false,true]]);
  assert.ok(view.history.every(h=>h.reason && h.actorMemberId && h.memberId));
  assert.equal((await correctionApi.readAttendanceCorrections({eventId:f.e.id,value:'USS-999999999'})).code,'NOT_REGISTERED_FOR_EVENT');
 });
 const audits=await query("SELECT count(*)::int n FROM uss.audit_logs WHERE action='check_in.corrected' AND change_summary->>'registrationId'=$1",[f.r.id]);
 assert.equal(audits[0].n,3);
});
