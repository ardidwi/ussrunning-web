// Part 2 email outbox on uss.notification_deliveries. PGlite only; Resend is always a fake, so no test sends real email.
import test,{before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID,randomBytes} from 'node:crypto';
import vm from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {citext} from '@electric-sql/pglite/contrib/citext';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {migrate,loadMigrations} from '../scripts/database/migrations.mjs';
const require=createRequire(import.meta.url),ts=require('typescript'),pg=new PGlite({extensions:{citext,pgcrypto}});
process.env.EVENT_PASS_TOKEN_KEYS=JSON.stringify({job:randomBytes(32).toString('hex')});process.env.EVENT_PASS_TOKEN_KEY_ID='job';
const query=async(text,params=[])=>(await pg.query(text,params)).rows;
const sql={query:(text,params=[])=>({text,params}),transaction:(statements)=>pg.transaction(async tx=>{const out=[];for(const q of statements)out.push((await tx.query(q.text,q.params)).rows);return out;})};
// Fake Resend SDK: records every call; `resend.next` decides the reply (ok, quota, 5xx, rejected).
const resend={calls:[],next:'ok'};
class FakeResend{emails={send:async(message,options)=>{resend.calls.push({message,options});
  if(resend.next==='quota')return{data:null,error:{name:'daily_quota_exceeded',statusCode:429,message:'PRIVATE'},headers:{'retry-after':'7200'}};
  if(resend.next==='quota-no-header')return{data:null,error:{name:'monthly_quota_exceeded',statusCode:429,message:'PRIVATE'},headers:null};
  if(resend.next==='5xx')return{data:null,error:{name:'internal_server_error',statusCode:503,message:'PRIVATE'},headers:{}};
  if(resend.next==='rejected')return{data:null,error:{name:'validation_error',statusCode:422,message:'PRIVATE'},headers:{}};
  return{data:{id:'resend-'+randomUUID()},error:null,headers:{}};}};}
const modules=new Map();
function load(file){file=resolve(file);if(modules.has(file))return modules.get(file).exports;const m={exports:{}};modules.set(file,m);
 const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const req=s=>{if(s==='server-only')return{};if(s==='@/lib/db')return{query,getSql:()=>sql};if(s==='resend')return{Resend:FakeResend};if(s==='next/server')return{after:()=>{}};
  if(s==='./account-provisioning')return{getCurrentAccount:async()=>null};
  // The provider SDK is never loaded: the flow is driven through its dependency seam below.
  if(s==='./server'||s==='./cutover-account'||s==='./verification-actions')return{};
  if(s.startsWith('@/'))return load(resolve(s.slice(2)+'.ts'));if(s.startsWith('.'))return load(resolve(dirname(file),s+'.ts'));return require(s);};
 vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:file})(req,m,m.exports);return m.exports;}
Object.assign(process.env,{RESEND_API_KEY:'fake-key',EMAIL_FROM_ADDRESS:'no-reply@example.test',APP_BASE_URL:'https://uss.example.test',EMAIL_PROVIDER_TIMEOUT_MS:'500'});
const verification=load('lib/auth/email-verification.ts'),outbox=load('lib/email/outbox.ts'),provider=load('lib/email/providers/resend.ts'),job=load('lib/notifications/notification-job.ts'),flow=load('lib/auth/flow-service.ts');
const migrations=await loadMigrations(new URL('../database/migrations/',import.meta.url));
before(async()=>{await migrate({query,transaction:s=>pg.transaction(async tx=>{for(const q of s)await tx.query(q.text,q.params);})},migrations);});
after(async()=>pg.close());
// Each test starts with an empty outbox and an unlimited day.
beforeEach(async()=>{await query("UPDATE uss.notification_deliveries SET cancelled_at=now(),last_error_code='TEST_SETTLED' WHERE cancelled_at IS NULL AND status<>'sent'");
 await query("UPDATE uss.notification_deliveries SET sent_at=sent_at-interval '2 days' WHERE status='sent' AND sent_at>now()-interval '2 days'");
 resend.calls.length=0;resend.next='ok';delete process.env.EMAIL_DAILY_LIMIT;delete process.env.EMAIL_DAILY_RESERVED_PRIORITY;});
const pending=async()=>(await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status) VALUES($1,$2,'pending_verification') RETURNING *",[randomUUID(),randomUUID()+'@example.test']))[0];
const rows=async a=>query("SELECT * FROM uss.notification_deliveries WHERE account_id=$1 AND notification_type='account.verify_email' ORDER BY queued_at,id",[a.id]);
const tokens=async a=>query("SELECT * FROM uss.email_verification_tokens WHERE account_id=$1 ORDER BY created_at,id",[a.id]);
const makeDue=async()=>query("UPDATE uss.notification_deliveries SET next_attempt_at=now()-interval '1 second' WHERE status='queued' AND cancelled_at IS NULL AND next_attempt_at IS NOT NULL");
const tokenOf=call=>new URLSearchParams(new URL(call.message.text.match(/Verify email: (.+)/)[1]).hash.slice(1)).get('token');
const fakeDelivery=()=>({provider:provider.createResendProvider('fake-key',500),from:'USS Running <no-reply@example.test>',baseUrl:'https://uss.example.test'});

test('Resend refusals: quota and 5xx are deferred with the provider wait, other refusals are not',async()=>{
 assert.equal(provider.deferSecondsFromHeaders({'Retry-After':'7200'}),7200);
 assert.equal(provider.deferSecondsFromHeaders({'ratelimit-reset':'30'}),60,'at least a minute');
 assert.equal(provider.deferSecondsFromHeaders({'retry-after':'999999'}),86400,'at most a day');
 assert.equal(provider.deferSecondsFromHeaders(null),3600,'no header: one hour');
 assert.equal(provider.deferSecondsFromHeaders({'retry-after':'soon'}),3600);
 const p=provider.createResendProvider('fake-key',500),msg={to:'a@example.test',from:'x@example.test',subject:'s',html:'h',text:'t',idempotencyKey:'k'};
 for(const [mode,deferred,wait] of [['quota',true,7200],['quota-no-header',true,3600],['5xx',true,3600],['rejected',false,undefined]]){
  resend.next=mode;const r=await p.send(msg);assert.equal(r.ok,false);assert.equal(r.deferred===true,deferred,mode);assert.equal(r.retryAfterSeconds,wait,mode);
  assert.equal(JSON.stringify(r).includes('PRIVATE'),false,'never forwards provider messages');}
});

test('quota exceeded at signup: the email is kept (deferred), not failed, and the member is told it is on its way',async()=>{
 const a=await pending();resend.next='quota';
 const result=await verification.issueEmailVerification(a.id);
 assert.deepEqual(result,{ok:true,code:'VERIFICATION_QUEUED'});
 const [row]=await rows(a);
 assert.equal(row.status,'queued');assert.equal(row.last_error_code,'EMAIL_DEFERRED');assert.equal(row.attempt_count,0,'a refusal is not an attempt');
 assert.equal(row.failed_at,null);assert.equal(row.cancelled_at,null);
 const wait=(new Date(row.next_attempt_at)-Date.now())/1000;assert.ok(wait>7100&&wait<=7200,'retry-after respected: '+wait);
});

test('one click, then wait: repeat clicks, signups and sign-ins while waiting create nothing new',async()=>{
 const a=await pending();resend.next='quota';await verification.issueEmailVerification(a.id);
 resend.calls.length=0;resend.next='ok';
 for(let i=0;i<3;i++)assert.deepEqual(await verification.issueEmailVerification(a.id),{ok:true,code:'VERIFICATION_QUEUED'});
 assert.deepEqual(await verification.issueEmailVerification(a.id,{onlyWithoutLiveLink:true}),{ok:true,code:'VERIFICATION_QUEUED'});
 assert.equal((await rows(a)).length,1);assert.equal((await tokens(a)).length,1);assert.equal(resend.calls.length,0);
});

test('double submit never queues two emails; a sent email blocks new ones for 10 minutes',async()=>{
 const a=await pending();
 const results=await Promise.all([verification.issueEmailVerification(a.id),verification.issueEmailVerification(a.id)]);
 assert.deepEqual(results.map(r=>r.code).sort(),['VERIFICATION_ISSUED','VERIFICATION_RESEND_COOLDOWN']);
 assert.equal((await rows(a)).length,1);assert.equal(resend.calls.length,1);
 const again=await verification.issueEmailVerification(a.id);
 assert.equal(again.code,'VERIFICATION_RESEND_COOLDOWN');assert.ok(again.retryAfterSeconds>590&&again.retryAfterSeconds<=600);
 assert.equal((await rows(a)).length,1);
});

test('max three verification emails per account per 24 hours',async()=>{
 const a=await pending();
 for(let i=0;i<3;i++){assert.equal((await verification.issueEmailVerification(a.id)).code,'VERIFICATION_ISSUED');
  await query("UPDATE uss.notification_deliveries SET sent_at=sent_at-interval '11 minutes' WHERE account_id=$1",[a.id]);
  await query("SET session_replication_role=replica");await query("UPDATE uss.email_verification_tokens SET created_at=created_at-interval '11 minutes' WHERE account_id=$1",[a.id]);await query("SET session_replication_role=origin");}
 const fourth=await verification.issueEmailVerification(a.id);
 assert.equal(fourth.code,'VERIFICATION_RATE_LIMITED');assert.equal(resend.calls.length,3);
});

test('the link is made at send time: the drained email carries a fresh proof and the old one stops working',async()=>{
 const a=await pending();resend.next='quota';await verification.issueEmailVerification(a.id);
 const [queuedProof]=await tokens(a);
 await query("SET session_replication_role=replica");await query("UPDATE uss.email_verification_tokens SET expires_at=now()-interval '1 minute',created_at=now()-interval '3 hours' WHERE id=$1",[queuedProof.id]);await query("SET session_replication_role=origin");
 resend.calls.length=0;resend.next='ok';await makeDue();
 const report=await outbox.drainVerificationEmails({...fakeDelivery(),ttlSeconds:1800},10);
 assert.equal(report.sent,1);assert.equal(resend.calls.length,1);
 const token=tokenOf(resend.calls[0]);
 const all=await tokens(a);assert.equal(all.length,2);assert.ok(all[0].invalidated_at,'old proof invalidated');
 assert.ok(new Date(all[1].expires_at)>Date.now()+1700_000,'fresh expiry at send time');
 assert.equal(resend.calls[0].options.idempotencyKey,(await rows(a))[0].idempotency_key+'/attempt-1');
 assert.equal((await rows(a))[0].status,'sent');
 assert.equal((await verification.verifyEmailProof(token)).code,'VERIFICATION_SUCCESS');
});

test('drain order: verification first, event mail next, welcome last; quota stops the run without dropping anything',async()=>{
 const v=await pending();resend.next='quota';await verification.issueEmailVerification(v.id);
 const w=await pending();await query("UPDATE uss.accounts SET status='active',email_verified_at=now() WHERE id=$1",[w.id]); // queues member_welcome
 resend.calls.length=0;resend.next='ok';await makeDue();
 const report=await job.runNotificationJob(fakeDelivery());
 assert.equal(report.verificationSent,1);
 const keys=resend.calls.map(c=>c.options.idempotencyKey);
 assert.match(keys[0],/^verification\//);assert.ok(keys.findIndex(k=>k.endsWith('/welcome'))>0,'welcome after verification');
 // A quota refusal mid-run: the row goes back to the queue, attempts unchanged, idempotency window restarted.
 const w2=await pending();await query("UPDATE uss.accounts SET status='active',email_verified_at=now() WHERE id=$1",[w2.id]);
 resend.calls.length=0;resend.next='quota';
 const stopped=await job.runNotificationJob(fakeDelivery());
 assert.equal(stopped.quotaStop,true);assert.equal(resend.calls.length,1,'stops after the first refusal');
 const [welcome]=await query("SELECT * FROM uss.notification_deliveries WHERE account_id=$1 AND notification_type='member_welcome'",[w2.id]);
 assert.equal(welcome.status,'queued');assert.equal(welcome.attempt_count,0);assert.equal(welcome.first_attempt_at,null);assert.equal(welcome.last_error_code,'EMAIL_DEFERRED');
 // Later, quota free again: it is sent.
 resend.next='ok';await makeDue();await job.runNotificationJob(fakeDelivery());
 assert.equal((await query("SELECT status FROM uss.notification_deliveries WHERE id=$1",[welcome.id]))[0].status,'sent');
});

test('the daily reserve holds welcome emails for verification; activation mail still goes out when the ledger says the day is used up',async()=>{
 const used=(await outbox.readBudget()).used;
 Object.assign(process.env,{EMAIL_DAILY_LIMIT:String(used+2),EMAIL_DAILY_RESERVED_PRIORITY:'2'});
 const w=await pending();await query("UPDATE uss.accounts SET status='active',email_verified_at=now() WHERE id=$1",[w.id]);
 const v=await pending();resend.next='quota';await verification.issueEmailVerification(v.id);resend.next='ok';resend.calls.length=0;await makeDue();
 const report=await job.runNotificationJob(fakeDelivery());
 assert.equal(report.verificationSent,1);assert.equal(report.heldForBudget,1,'welcome held by the reserve');
 assert.equal((await query("SELECT status FROM uss.notification_deliveries WHERE account_id=$1 AND notification_type='member_welcome'",[w.id]))[0].status,'queued');
 // The ledger day is now used up, but Resend's own quota decides for activation mail (its day is not the UTC day).
 const v2=await pending();assert.equal((await verification.issueEmailVerification(v2.id)).code,'VERIFICATION_ISSUED');
 const v3=await pending();assert.equal((await outbox.readBudget()).remaining,0);
 assert.equal((await verification.issueEmailVerification(v3.id)).code,'VERIFICATION_ISSUED');
 // ...and when Resend refuses, the email waits in the outbox instead.
 const v4=await pending();resend.next='quota';
 assert.deepEqual(await verification.issueEmailVerification(v4.id),{ok:true,code:'VERIFICATION_QUEUED'});
 assert.equal((await rows(v4))[0].last_error_code,'EMAIL_DEFERRED');
 assert.equal(await outbox.outboxIsHolding(),true,'new signups now see "on its way"');
});

test('admin summary counts queued, deferred, sent today, failed, the allowance and overdue activation emails',async()=>{
 const a=await pending();resend.next='quota';await verification.issueEmailVerification(a.id);
 let s=await outbox.readOutboxSummary();assert.equal(s.deferred,1);assert.equal(s.verificationOverdue,0);assert.equal(s.dailyLimit,100);
 assert.equal(s.remainingToday,100-s.sentToday);
 const [row]=await rows(a);
 await query("SET session_replication_role=replica");await query("UPDATE uss.notification_deliveries SET queued_at=now()-interval '21 hours' WHERE id=$1",[row.id]);await query("SET session_replication_role=origin");
 s=await outbox.readOutboxSummary();assert.equal(s.verificationOverdue,1,'alert past 20 hours');
 assert.equal(JSON.stringify(s).includes('@'),false,'counts only');
});

test('member copy states: waiting, sent with countdown and daily limit are never errors; neutral signup matches a new signup',async()=>{
 const form=fields=>{const f=new FormData();for(const [k,v] of Object.entries(fields))f.set(k,v);return f;};
 const account={id:randomUUID(),email:'new@example.test',status:'pending_verification',emailVerifiedAt:null};
 const deps=over=>({configured:()=>true,login:async()=>({data:{user:{id:'p'}}}),signup:async()=>({data:{user:{id:'p'},token:'t'}}),account:async()=>account,consent:async()=>{},
  resend:async()=>({ok:true,code:'VERIFICATION_ISSUED',retryAfterSeconds:600}),verify:async()=>({ok:false,code:'VERIFICATION_INVALID'}),forgot:async()=>({}),reset:async()=>({}),
  rateLimit:async()=>({allowed:true}),outboxHolding:async()=>false,...over});
 const reg=form({email:'new@example.test',password:'Correct-Horse-9-Battery',confirmPassword:'Correct-Horse-9-Battery',fullName:'New Runner',consent:'true'});
 for(const [code,status,retry] of [['VERIFICATION_ISSUED','sent',600],['VERIFICATION_QUEUED','waiting',undefined],['VERIFICATION_RESEND_COOLDOWN','sent',300],['VERIFICATION_RATE_LIMITED','limited',3600]]){
  const delivery={ok:code==='VERIFICATION_ISSUED'||code==='VERIFICATION_QUEUED',code,...(retry?{retryAfterSeconds:retry}:{})};
  const signup=await flow.executeAuthFlow('register',reg,undefined,deps({resend:async()=>delivery}));
  assert.equal(signup.state,'verification_required');assert.equal(signup.emailStatus,status,code);assert.equal(signup.verificationError,undefined,code);
  const again=await flow.executeAuthFlow('resend',form({}),undefined,deps({resend:async()=>delivery}));
  assert.equal(again.state,'resend_sent',code);assert.equal(again.emailStatus,status,code);
 }
 const existing=async holding=>flow.executeAuthFlow('register',reg,undefined,deps({signup:async()=>({error:{code:'user_already_exists',status:422}}),outboxHolding:async()=>holding}));
 assert.equal((await existing(true)).emailStatus,'waiting','while emails are held, every signup sees "on its way"');
 assert.equal((await existing(false)).emailStatus,'sent');
 assert.equal((await existing(true)).state,'verification_required','never an error');
});

test('member-facing copy is verbatim and avoids system words',async()=>{
 const {activationCopy,formatCountdown}=load('lib/auth/activation-copy.ts');
 assert.equal(activationCopy.signupWaitingTitle,"You're in! Check your inbox soon");
 assert.equal(activationCopy.resendCountdown(formatCountdown(65)),'You can ask for a new one in 01:05.');
 assert.equal(formatCountdown(600),'10:00');
 for(const value of Object.values(activationCopy)){const text=typeof value==='function'?value('00:00'):value;
  assert.doesNotMatch(text,/\b(queue|quota|deferred|error|code)\b/i,text);}
});

const ageAccount=async(a,minutes)=>{await query("UPDATE uss.notification_deliveries SET sent_at=sent_at-make_interval(mins=>$2) WHERE account_id=$1 AND sent_at IS NOT NULL",[a.id,minutes]);
 await query("SET session_replication_role=replica");try{await query("UPDATE uss.email_verification_tokens SET created_at=created_at-make_interval(mins=>$2) WHERE account_id=$1",[a.id,minutes]);}finally{await query("SET session_replication_role=origin");}};

test('a link refreshed by the outbox at send time does not count against the member 3-per-24h limit',async()=>{
 const a=await pending();resend.next='quota';
 assert.equal((await verification.issueEmailVerification(a.id)).code,'VERIFICATION_QUEUED','member request 1 (signup), held');
 resend.next='ok';await makeDue();
 assert.equal((await outbox.drainVerificationEmails({...fakeDelivery(),ttlSeconds:1800},10)).sent,1,'system refresh + send');
 const [audit]=await query("SELECT l.actor_account_id,l.change_summary FROM uss.audit_logs l JOIN uss.email_verification_tokens v ON v.id=l.entity_id WHERE v.account_id=$1 AND l.action='account.verification_refreshed'",[a.id]);
 assert.equal(audit.actor_account_id,null);assert.equal(audit.change_summary.initiator,'system');
 assert.equal(JSON.stringify(audit.change_summary).includes('@'),false);
 assert.equal(await outbox.systemRefreshCount(a.id,86400),1);
 await ageAccount(a,11);assert.equal((await verification.issueEmailVerification(a.id)).code,'VERIFICATION_ISSUED','member request 2');
 await ageAccount(a,11);assert.equal((await verification.issueEmailVerification(a.id)).code,'VERIFICATION_ISSUED','member request 3 (4 proofs exist, 3 by the member)');
 await ageAccount(a,11);assert.equal((await verification.issueEmailVerification(a.id)).code,'VERIFICATION_RATE_LIMITED','a 4th member request is limited');
});

test('24-hour links (EMAIL_VERIFICATION_TTL_MINUTES=1440): proof expiry, email wording, drain refresh and sign-in resend all use 24 hours',async()=>{
 const {linkLifetime}=load('lib/email/templates.ts'),config=load('lib/email/config.ts');
 assert.equal(linkLifetime(30),'30 minutes');assert.equal(linkLifetime(60),'1 hour');assert.equal(linkLifetime(1440),'24 hours');assert.equal(linkLifetime(90),'90 minutes');
 process.env.EMAIL_VERIFICATION_TTL_MINUTES='1440';
 try{
  assert.equal(config.verificationTtlSeconds(),86400);
  const a=await pending();assert.equal((await verification.issueEmailVerification(a.id)).code,'VERIFICATION_ISSUED');
  const [proof]=await tokens(a);assert.equal(new Date(proof.expires_at)-new Date(proof.created_at),86400000);
  assert.match(resend.calls.at(-1).message.text,/This link expires in 24 hours and can be used once\./);
  // Sign-in of a pending account with the 24h policy: a live link means nothing new is sent (and the SQL policy accepts it).
  const b=await pending();assert.equal((await verification.issueEmailVerification(b.id,{onlyWithoutLiveLink:true})).code,'VERIFICATION_ISSUED');
  await ageAccount(b,11);const auto=await verification.issueEmailVerification(b.id,{onlyWithoutLiveLink:true});
  assert.equal(auto.code,'VERIFICATION_RESEND_COOLDOWN');assert.ok(auto.retryAfterSeconds>80000,'the live 24h link is kept');
  // The cron drain makes 24-hour links at send time.
  const c=await pending();resend.next='quota';await verification.issueEmailVerification(c.id);resend.next='ok';await makeDue();
  await job.runNotificationJob(fakeDelivery());
  const fresh=(await tokens(c)).at(-1);assert.equal(new Date(fresh.expires_at)-new Date(fresh.created_at),86400000);
  assert.match(resend.calls.at(-1).message.text,/expires in 24 hours/);
 }finally{delete process.env.EMAIL_VERIFICATION_TTL_MINUTES;}
});

test('P0b: the selected run survives activation, including a link the outbox regenerates later; it never reserves a place',async()=>{
 const intent=load('lib/auth/verification-intent.ts');
 const slug='p0b-intent-'+randomUUID().slice(0,8),path='/runs/'+slug;
 const [event]=await query(`INSERT INTO uss.events(slug,title,starts_at,ends_at,status,capacity,venue_name,timezone,checkin_enabled)
  VALUES($1,'Intent Run',now()+interval '9 days',now()+interval '9 days 3 hours','registration_open',NULL,'Synthetic venue','Asia/Jakarta',false) RETURNING id`,[slug]);
 const linkOf=call=>new URL(call.message.text.match(/Verify email: (.+)/)[1]);
 // Signup from the run while the daily quota is used up: the email waits in the outbox.
 const a=await pending();resend.next='quota';
 assert.equal((await verification.issueEmailVerification(a.id,{returnTo:path})).code,'VERIFICATION_QUEUED');
 const audit=await query("SELECT change_summary FROM uss.audit_logs WHERE entity_id=$1 AND action='account.verification_intent'",[a.id]);
 assert.deepEqual(audit.map(r=>r.change_summary),[{eventId:event.id}],'only the event id is stored');
 // Hours later the cron regenerates the link at send time: it still leads back to the run.
 resend.calls.length=0;resend.next='ok';await makeDue();
 const report=await job.runNotificationJob(fakeDelivery());
 assert.equal(report.verificationSent,1);
 const link=linkOf(resend.calls[0]);
 assert.equal(link.search,'','no proof or intent in the HTTP query');
 assert.equal(new URLSearchParams(link.hash.slice(1)).get('returnTo'),path);
 assert.equal((await verification.verifyEmailProof(new URLSearchParams(link.hash.slice(1)).get('token'))).code,'VERIFICATION_SUCCESS');
 // A request without a run keeps the recorded one; repeating the same run records nothing new.
 assert.equal(await intent.verificationIntentPath(a.id),path);
 await intent.recordVerificationIntent(a.id,path);
 assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE entity_id=$1 AND action='account.verification_intent'",[a.id]))[0].n,1);
 // Unsafe, unknown or non-public destinations are never stored or linked.
 const b=await pending();
 for(const unsafe of ['/admin','https://evil.example','/runs/'+slug+'?x=1','/runs/does-not-exist-'+randomUUID().slice(0,8)])await intent.recordVerificationIntent(b.id,unsafe);
 assert.equal(await intent.verificationIntentPath(b.id),undefined);
 await query("UPDATE uss.events SET visibility='members_only' WHERE id=$1",[event.id]);
 assert.equal(await intent.verificationIntentPath(a.id),undefined,'a run that is no longer public is dropped');
 await query("UPDATE uss.events SET visibility='public' WHERE id=$1",[event.id]);
 // Navigation intent only: activation never registers the member for the run.
 assert.equal((await query("SELECT count(*)::int n FROM uss.event_registrations WHERE account_id=$1",[a.id]))[0].n,0);
});
