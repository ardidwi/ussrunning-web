// 038 offline check-in: switch, preparation, per-operation processing, receipts, budgets, guards and retention. PGlite only.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {citext} from '@electric-sql/pglite/contrib/citext';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {migrate,loadMigrations} from '../scripts/database/migrations.mjs';
import {completeMemberFixture} from './member-identity-fixtures.mjs';
const pg=new PGlite({extensions:{citext,pgcrypto}});
const query=async(text,params=[])=>(await pg.query(text,params)).rows;
const one=async(text,params=[])=>(await query(text,params))[0];
const migrations=await loadMigrations(new URL('../database/migrations/',import.meta.url));
before(async()=>{await migrate({query,transaction:s=>pg.transaction(async tx=>{for(const q of s)await tx.query(q.text,q.params);})},migrations);});
after(async()=>pg.close());

const account=async(roles=['member'],status='active')=>{
  const a=await one(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at)
    VALUES($1,$2,$3,CASE WHEN $3='pending_verification' THEN NULL ELSE now() END) RETURNING *`,[randomUUID(),randomUUID()+'@example.test',status]);
  for(const r of roles)await query('INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2',[a.id,r]);
  if(status==='active')await completeMemberFixture(query,a.id);
  return a;
};
let boss=null,boss2=null;
const supers=async()=>{if(!boss){boss=await account(['member','super_admin']);boss2=await account(['member','super_admin']);}return boss.id;};
const state=()=>one('SELECT uss.offline_check_in_state() AS s').then(r=>r.s);
const setSwitch=async(on,actor)=>{const s=await state();return (await one('SELECT uss.set_offline_check_in($1,$2,$3,$4) AS r',[actor??await supers(),on,s.version,'Offline pilot rehearsal'])).r;};
const run=async(over={})=>(await one(`INSERT INTO uss.events(slug,title,starts_at,ends_at,status,checkin_enabled,checkin_opens_at,checkin_closes_at)
  VALUES($1,'Offline run',now()-interval '1 hour',now()+interval '3 hours','registration_open',true,now()-interval '1 hour',now()+interval '2 hours') RETURNING *`,[randomUUID()]));
const assign=async(crewId,eventId,expiry="now()+interval '6 hours'")=>{
  const cur=await one('SELECT version FROM uss.event_crew_assignments WHERE event_id=$1 AND account_id=$2',[eventId,crewId]);
  return one(`SELECT * FROM uss.manage_event_crew_assignment($1,$2,$3,'grant',$4,${expiry},'Gate duty for the run')`,[await supers(),crewId,eventId,cur?.version??0]);
};
// An active assignment cannot be granted twice: a changed version means revoke, then grant again.
const regrant=async(crewId,eventId,expiry)=>{const cur=await one('SELECT version FROM uss.event_crew_assignments WHERE event_id=$1 AND account_id=$2',[eventId,crewId]);
  assert.equal((await one(`SELECT * FROM uss.manage_event_crew_assignment($1,$2,$3,'revoke',$4,NULL,'Changing the shift')`,[await supers(),crewId,eventId,cur.version])).code,'OK');
  assert.equal((await assign(crewId,eventId,expiry)).code,'OK');};
const prepare=(actor,eventId,device,clientTime=new Date())=>one('SELECT uss.prepare_offline_run($1,$2,$3,$4) AS r',[actor,eventId,device,clientTime]).then(r=>r.r);
const proc=(actor,prep,device,op,kind,cred,captured=new Date(),sent=new Date())=>
  one('SELECT uss.process_offline_operation($1,$2,$3,$4,$5,$6,$7,$8) AS r',[actor,prep,device,op,kind,cred,captured,sent]).then(r=>r.r);
const receipts=(actor,prep,device,ids)=>one('SELECT uss.read_offline_receipts($1,$2,$3,$4::uuid[]) AS r',[actor,prep,device,ids]).then(r=>r.r);
const register=async(eventId,status='confirmed',acc=null)=>{const a=acc??await account();
  const r=await one("INSERT INTO uss.event_registrations(event_id,account_id,status,cancelled_at) VALUES($1,$2,$3,CASE WHEN $3='cancelled' THEN now() END) RETURNING id",[eventId,a.id,status]);
  const c=await one('SELECT barcode_value,member_number::text AS n FROM uss.accounts WHERE id=$1',[a.id]);return {a,reg:r.id,card:c.barcode_value,ussId:c.n};};
const checkIns=reg=>query('SELECT * FROM uss.check_ins WHERE registration_id=$1',[reg]);
// A crew member, a live run with an assignment, the switch on and a current preparation.
const scene=async()=>{await supers();if(!(await state()).enabled)await setSwitch(true);
  const crew=await account(['member','event_crew']),ev=await run();await assign(crew.id,ev.id);const device=randomUUID();
  const p=await prepare(crew.id,ev.id,device);assert.equal(p.code,'OK');return {crew,ev,device,p,prep:p.preparationRef};};

test('038 is additive: existing attendance stays server-timed and the switch starts off',async()=>{
  const s=await state();assert.equal(s.enabled,false);assert.equal(s.version,1);
  const ev=await run(),{reg}=await register(ev.id);
  await query('INSERT INTO uss.check_ins(event_id,registration_id) VALUES($1,$2)',[ev.id,reg]);
  const [c]=await checkIns(reg);assert.equal(c.time_source,'server');assert.equal(c.offline_operation_id,null);
  const crew=await account(['member','event_crew']);await assign(crew.id,ev.id);
  assert.equal((await prepare(crew.id,ev.id,randomUUID())).code,'OFFLINE_DISABLED');
  assert.equal((await proc(crew.id,randomUUID(),randomUUID(),randomUUID(),'uss_id','1')).code,'OFFLINE_DISABLED');
  assert.equal((await query('SELECT 1 FROM uss.offline_preparations')).length,0);
});

test('switch: super admin only, reasoned, versioned and audited',async()=>{
  const admin=await account(['member','admin']),s=await state();
  assert.equal((await one('SELECT uss.set_offline_check_in($1,true,$2,$3) AS r',[admin.id,s.version,'Pilot reason here'])).r.code,'OFFLINE_SWITCH_FORBIDDEN');
  assert.equal((await one('SELECT uss.set_offline_check_in($1,true,$2,$3) AS r',[await supers(),s.version,'no'])).r.code,'OFFLINE_SWITCH_INVALID');
  assert.equal((await one('SELECT uss.set_offline_check_in($1,true,$2,$3) AS r',[await supers(),s.version+5,'Pilot reason here'])).r.code,'OFFLINE_SWITCH_CONFLICT');
  const on=await setSwitch(true);assert.equal(on.code,'OK');assert.equal(on.enabled,true);assert.equal(on.version,s.version+1);
  const off=await setSwitch(false);assert.equal(off.enabled,false);
  const audit=await query("SELECT change_summary FROM uss.audit_logs WHERE action='offline_check_in.switch_changed' ORDER BY created_at");
  assert.equal(audit.length,2);assert.deepEqual(Object.keys(audit[0].change_summary).sort(),['enabled','reason','version']);
  await assert.rejects(query('DELETE FROM uss.offline_check_in_switch'),/append-only/);
});

test('prepare: event_crew role and a live assignment are required; an admin role never substitutes',async()=>{
  await supers();await setSwitch(true);const ev=await run();
  const admin=await account(['member','admin']),dual=await account(['member','super_admin']);
  assert.equal((await prepare(admin.id,ev.id,randomUUID())).code,'OFFLINE_FORBIDDEN');
  assert.equal((await prepare(dual.id,ev.id,randomUUID())).code,'OFFLINE_FORBIDDEN','a super admin without event_crew is refused');
  assert.equal((await one(`SELECT * FROM uss.manage_event_crew_assignment($1,$1,$2,'grant',0,now()+interval '5 hours','Self assignment try')`,[boss.id,ev.id])).code,'CREW_ASSIGNMENT_INVALID','self-assignment stays refused');
  await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='event_crew'",[dual.id]);
  assert.equal((await prepare(dual.id,ev.id,randomUUID())).code,'OFFLINE_FORBIDDEN','role without assignment is refused');
  assert.equal((await one(`SELECT * FROM uss.manage_event_crew_assignment($1,$2,$3,'grant',0,now()+interval '6 hours','Gate duty, other super admin')`,[boss2.id,dual.id,ev.id])).code,'OK');
  const device=randomUUID(),p=await prepare(dual.id,ev.id,device);
  assert.equal(p.code,'OK');assert.equal(p.assignmentVersion,1);assert.equal(p.deviceRef,device);assert.equal(p.eventId,ev.id);
  assert.notEqual(p.operatorRef,dual.id);
  assert.equal(+new Date(p.expiresAt),+new Date(ev.checkin_closes_at)+3*3600e3,'expiry = close + 3 h when the assignment runs longer');
  const again=await prepare(dual.id,ev.id,device);assert.equal(again.preparationRef,p.preparationRef);assert.equal(again.expiresAt,p.expiresAt,'idempotent, never extended');
  const other=await prepare(dual.id,ev.id,randomUUID());assert.notEqual(other.preparationRef,p.preparationRef);assert.equal(other.operatorRef,p.operatorRef,'one operator ref per run and account');
  assert.equal((await query("SELECT 1 FROM uss.audit_logs WHERE action='offline_check_in.prepared' AND entity_id=$1",[ev.id])).length,2);
});

test('prepare: clock, window, short assignment, version change and expiry',async()=>{
  const {crew,ev,device,p}=await scene();
  assert.equal((await prepare(crew.id,ev.id,randomUUID(),new Date(Date.now()-11*60e3))).code,'OFFLINE_CLOCK');
  const short=await account(['member','event_crew']);await assign(short.id,ev.id,"now()+interval '30 minutes'");
  const sp=await prepare(short.id,ev.id,randomUUID());assert.ok(Math.abs(+new Date(sp.expiresAt)-(Date.now()+30*60e3))<60e3,'expiry = assignment expiry when earlier');
  await regrant(crew.id,ev.id,"now()+interval '7 hours'");
  const np=await prepare(crew.id,ev.id,device);assert.equal(np.code,'OK');assert.notEqual(np.preparationRef,p.preparationRef);assert.equal(np.assignmentVersion,3);
  assert.equal((await one('SELECT status FROM uss.offline_preparations WHERE id=$1',[p.preparationRef])).status,'superseded');
  const ev2=await run();await assign(crew.id,ev2.id);
  await query("UPDATE uss.events SET checkin_closes_at=now()-interval '1 minute' WHERE id=$1",[ev2.id]);
  assert.equal((await prepare(crew.id,ev2.id,randomUUID())).code,'OFFLINE_WINDOW_CLOSED');
  const ev3=await run();await assign(crew.id,ev3.id);await query("UPDATE uss.events SET checkin_enabled=false WHERE id=$1",[ev3.id]);
  assert.equal((await prepare(crew.id,ev3.id,randomUUID())).code,'OFFLINE_RUN_UNAVAILABLE');
  // An expired current preparation is refused, not silently replaced.
  const d=randomUUID(),ev4=await run();await assign(crew.id,ev4.id);const asg=await one('SELECT version FROM uss.event_crew_assignments WHERE event_id=$1 AND account_id=$2',[ev4.id,crew.id]);
  await query(`INSERT INTO uss.offline_preparations(event_id,account_id,operator_ref,device_ref,assignment_version,opens_at,closes_at,run_ends_at,issued_at,expires_at,clock_offset_ms)
    VALUES($1,$2,gen_random_uuid(),$3,$4,now()-interval '1 hour',now()+interval '2 hours',now()+interval '3 hours',now()-interval '2 hours',now()-interval '1 minute',0)`,[ev4.id,crew.id,d,asg.version]);
  assert.equal((await prepare(crew.id,ev4.id,d)).code,'PREPARATION_EXPIRED');
});

test('process: confirmed once with offline-reported time; repeat returns the same outcome; changed content is a conflict',async()=>{
  const {crew,ev,device,prep}=await scene(),m=await register(ev.id),op=randomUUID(),at=new Date(Date.now()-60e3);
  const r=await proc(crew.id,prep,device,op,'member_card',m.card,at);
  assert.equal(r.code,'OK');assert.equal(r.outcome,'CONFIRMED');assert.equal(r.reason,null);assert.equal(r.attendance,'effective');assert.equal(r.repeat,false);
  const [c]=await checkIns(m.reg);
  assert.equal(c.time_source,'offline_reported');assert.equal(c.offline_operation_id,op);assert.equal(c.checked_in_by,crew.id);assert.equal(c.crew_credential,'member_card');
  assert.ok(Math.abs(+c.checked_in_at-+at)<1000,'checked_in_at is the capture time (offset 0 here)');
  const rec=await one('SELECT * FROM uss.offline_operation_receipts WHERE operation_id=$1',[op]);
  assert.equal(rec.outcome,'CONFIRMED');assert.equal(rec.check_in_id,c.id);assert.equal(rec.payload_fingerprint.length,32);
  assert.ok(!JSON.stringify(rec).includes(m.card),'no raw credential in the receipt');
  const rep=await proc(crew.id,prep,device,op,'member_card',m.card,at);
  assert.equal(rep.outcome,'CONFIRMED');assert.equal(rep.repeat,true);assert.equal((await checkIns(m.reg)).length,1);
  const conflict=await proc(crew.id,prep,device,op,'member_card',m.card,new Date(+at+1000));
  assert.equal(conflict.outcome,'CONFLICT');assert.equal((await checkIns(m.reg)).length,1);
  assert.equal((await query('SELECT 1 FROM uss.offline_operation_receipts WHERE operation_id=$1',[op])).length,1);
  const audit=await query("SELECT change_summary FROM uss.audit_logs WHERE action='offline_check_in.operation_processed' AND change_summary->>'operationId'=$1",[op]);
  assert.equal(audit.length,2,'one row for the processing and one for the conflict; none for the repeat');
  assert.ok(!JSON.stringify(audit).includes(m.card));
  const second=await proc(crew.id,prep,device,randomUUID(),'uss_id',m.ussId);
  assert.equal(second.outcome,'ALREADY_CHECKED_IN');assert.equal(+new Date(second.checkedInAt),+c.checked_in_at);
});

test('process: online check-in first, voided attendance, cancelled event',async()=>{
  const {crew,ev,device,prep}=await scene();
  const online=await register(ev.id);await query("INSERT INTO uss.check_ins(event_id,registration_id,checked_in_by,crew_credential) VALUES($1,$2,$3,'member_card')",[ev.id,online.reg,crew.id]);
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'member_card',online.card)).outcome,'ALREADY_CHECKED_IN');
  const v=await register(ev.id);await query("INSERT INTO uss.check_ins(event_id,registration_id) VALUES($1,$2)",[ev.id,v.reg]);
  assert.equal((await one("SELECT * FROM uss.correct_attendance($1,$2,$3,'void','Marked by mistake at gate',NULL)",[boss.id,ev.id,v.reg])).code,'OK');
  const before=(await checkIns(v.reg))[0];
  const r=await proc(crew.id,prep,device,randomUUID(),'member_card',v.card);
  assert.equal(r.outcome,'REVIEW');assert.equal(r.reason,'CORRECTED');assert.equal(r.attendance,'voided');
  assert.deepEqual((await checkIns(v.reg))[0],before,'the void is untouched');
  const x=await register(ev.id);await query("UPDATE uss.events SET status='cancelled' WHERE id=$1",[ev.id]);
  const rej=await proc(crew.id,prep,device,randomUUID(),'member_card',x.card);
  assert.equal(rej.outcome,'REJECTED');assert.equal(rej.reason,'EVENT_CANCELLED');assert.equal((await checkIns(x.reg)).length,0);
});

test('process: unknown, not registered, ineligible, waitlist and cancelled registration go to review without writes',async()=>{
  const {crew,ev,device,prep}=await scene();
  const out=async cred=>(await proc(crew.id,prep,device,randomUUID(),'member_card',cred)).reason;
  assert.equal(await out('USS-NOPE-'+randomUUID().slice(0,8)),'UNKNOWN_CREDENTIAL');
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'uss_id','987654321')).reason,'UNKNOWN_CREDENTIAL');
  const stranger=await account(),sc=(await one('SELECT barcode_value FROM uss.accounts WHERE id=$1',[stranger.id])).barcode_value;
  assert.equal(await out(sc),'NOT_REGISTERED');
  const sus=await register(ev.id);await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1",[sus.a.id]);
  assert.equal(await out(sus.card),'INELIGIBLE');
  const wait=await register(ev.id,'waitlisted');assert.equal(await out(wait.card),'NO_PLACE');
  const gone=await register(ev.id,'cancelled');assert.equal(await out(gone.card),'NO_PLACE');
  for(const m of [sus,wait,gone])assert.equal((await checkIns(m.reg)).length,0);
  const rows=await query("SELECT outcome,reason FROM uss.offline_operation_receipts WHERE preparation_id=$1",[prep]);
  assert.equal(rows.length,6);assert.ok(rows.every(r=>r.outcome==='REVIEW'));
});

test('process: clock skew, capture outside the window and late sync go to review',async()=>{
  const {crew,ev,device,prep}=await scene(),m=await register(ev.id);
  const r1=await proc(crew.id,prep,device,randomUUID(),'member_card',m.card,new Date(),new Date(Date.now()-11*60e3));
  assert.equal(r1.reason,'CLOCK','sync clock more than 10 minutes off');
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'member_card',m.card,new Date(Date.now()+11*60e3))).reason,'CLOCK','capture in the future');
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'member_card',m.card,new Date(Date.now()-2*3600e3))).reason,'CLOCK','capture before preparation');
  await query("UPDATE uss.events SET checkin_closes_at=now()-interval '1 minute' WHERE id=$1",[ev.id]);
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'member_card',m.card)).reason,'OUTSIDE_WINDOW','the current window narrowed');
  assert.equal((await checkIns(m.reg)).length,0);
  // Late sync: an in-window capture uploaded more than 24 hours after the run end.
  const old=await one(`INSERT INTO uss.events(slug,title,starts_at,ends_at,status,checkin_enabled,checkin_opens_at,checkin_closes_at)
    VALUES($1,'Old run',now()-interval '30 hours',now()-interval '25 hours','registration_closed',true,now()-interval '30 hours',now()-interval '26 hours') RETURNING *`,[randomUUID()]);
  await assign(crew.id,old.id);const asg=await one('SELECT version FROM uss.event_crew_assignments WHERE event_id=$1 AND account_id=$2',[old.id,crew.id]);
  const lp=await one(`INSERT INTO uss.offline_preparations(event_id,account_id,operator_ref,device_ref,assignment_version,opens_at,closes_at,run_ends_at,issued_at,expires_at,clock_offset_ms)
    VALUES($1,$2,gen_random_uuid(),$3,$4,now()-interval '30 hours',now()-interval '26 hours',now()-interval '25 hours',now()-interval '31 hours',now()-interval '23 hours',0) RETURNING id`,[old.id,crew.id,device,asg.version]);
  const lm=await register(old.id);
  const late=await proc(crew.id,lp.id,device,randomUUID(),'member_card',lm.card,new Date(Date.now()-28*3600e3));
  assert.equal(late.reason,'LATE_SYNC');assert.equal((await checkIns(lm.reg)).length,0);
});

test('process: revoked or changed assignment and foreign scope write nothing',async()=>{
  const {crew,ev,device,prep}=await scene(),m=await register(ev.id);
  assert.equal((await proc(crew.id,prep,randomUUID(),randomUUID(),'member_card',m.card)).code,'PREPARATION_UNKNOWN','another device');
  const other=await account(['member','event_crew']);
  assert.equal((await proc(other.id,prep,device,randomUUID(),'member_card',m.card)).code,'PREPARATION_UNKNOWN','another account');
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'uss_id','12ab')).code,'OFFLINE_INVALID_REQUEST');
  await regrant(crew.id,ev.id,"now()+interval '8 hours'");
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'member_card',m.card)).code,'AUTHORIZATION_CONFLICT','version changed');
  const cur=await one('SELECT version FROM uss.event_crew_assignments WHERE event_id=$1 AND account_id=$2',[ev.id,crew.id]);
  assert.equal((await one(`SELECT * FROM uss.manage_event_crew_assignment($1,$2,$3,'revoke',$4,NULL,'Shift ended early')`,[boss.id,crew.id,ev.id,cur.version])).code,'OK');
  const p2=await one('SELECT id FROM uss.offline_preparations WHERE account_id=$1 AND event_id=$2 AND status=$3',[crew.id,ev.id,'current']);
  assert.equal((await proc(crew.id,p2?.id??prep,device,randomUUID(),'member_card',m.card)).code,'AUTHORIZATION_CONFLICT','revoked');
  await query("DELETE FROM uss.account_roles WHERE account_id=$1 AND role_id=(SELECT id FROM uss.roles WHERE code='event_crew')",[crew.id]);
  assert.equal((await proc(crew.id,prep,device,randomUUID(),'member_card',m.card)).code,'AUTHORIZATION_CONFLICT','role removed');
  assert.equal((await query('SELECT 1 FROM uss.offline_operation_receipts WHERE preparation_id=$1',[prep])).length,0);
  assert.equal((await checkIns(m.reg)).length,0);
});

test('status read: own scope only, foreign ids are NOT_RECEIVED, works with the switch off',async()=>{
  const {crew,ev,device,prep}=await scene(),m=await register(ev.id),op=randomUUID(),missing=randomUUID();
  await proc(crew.id,prep,device,op,'member_card',m.card);
  const other=await scene(),om=await register(other.ev.id),foreign=randomUUID();
  await proc(other.crew.id,other.prep,other.device,foreign,'member_card',om.card);
  await setSwitch(false);
  const r=await receipts(crew.id,prep,device,[op,missing,foreign]);
  assert.equal(r.code,'OK');assert.deepEqual(r.items.map(i=>i.status),['RECEIVED','NOT_RECEIVED','NOT_RECEIVED']);
  assert.equal(r.items[0].outcome,'CONFIRMED');assert.equal(r.items[0].attendance,'effective');
  assert.equal((await receipts(other.crew.id,prep,device,[op])).code,'PREPARATION_UNKNOWN');
  assert.equal((await receipts(crew.id,prep,device,[op,op])).code,'OFFLINE_INVALID_REQUEST');
  assert.equal((await receipts(crew.id,prep,device,Array.from({length:26},()=>randomUUID()))).code,'OFFLINE_INVALID_REQUEST');
  // A later 036 void shows as current attendance while the receipt keeps its original outcome.
  assert.equal((await one("SELECT * FROM uss.correct_attendance($1,$2,$3,'void','Scanned the wrong runner',NULL)",[boss.id,ev.id,m.reg])).code,'OK');
  const after=(await receipts(crew.id,prep,device,[op])).items[0];assert.equal(after.outcome,'CONFIRMED');assert.equal(after.attendance,'voided');
  await setSwitch(true);
});

test('budgets: counted per item per operator and run, with retry-after',async()=>{
  const {crew,device,prep}=await scene();
  const take=n=>one("SELECT uss.consume_offline_budget($1,$2,$3,'sync',$4) AS r",[crew.id,prep,device,n]).then(r=>r.r);
  for(let i=0;i<12;i++)assert.equal((await take(25)).code,'OK');
  const lim=await take(1);assert.equal(lim.code,'RATE_LIMITED');assert.ok(lim.retryAfterSeconds>=1&&lim.retryAfterSeconds<=60);
  assert.equal((await one("SELECT uss.consume_offline_budget($1,$2,$3,'status',25) AS r",[crew.id,prep,device])).r.code,'OK','status has its own budget');
  assert.equal((await take(26)).code,'OFFLINE_INVALID_REQUEST');
  assert.equal((await one("SELECT uss.consume_offline_budget($1,$2,$3,'sync',1) AS r",[crew.id,prep,randomUUID()])).r.code,'PREPARATION_UNKNOWN');
});

test('guards: receipts, preparations and offline attendance are immutable; offline rows need their operation',async()=>{
  const {crew,ev,device,prep}=await scene(),m=await register(ev.id),op=randomUUID();
  await proc(crew.id,prep,device,op,'member_card',m.card);
  await assert.rejects(query("UPDATE uss.offline_operation_receipts SET outcome='REVIEW',reason='CLOCK' WHERE operation_id=$1",[op]),/append-only/);
  await assert.rejects(query('DELETE FROM uss.offline_operation_receipts WHERE operation_id=$1',[op]),/append-only/);
  await assert.rejects(query('TRUNCATE uss.offline_operation_receipts CASCADE'),/append-only/);
  await assert.rejects(query("UPDATE uss.offline_preparations SET expires_at=expires_at+interval '1 day' WHERE id=$1",[prep]),/immutable/);
  await assert.rejects(query('DELETE FROM uss.offline_preparations WHERE id=$1',[prep]),/retention/);
  await assert.rejects(query("UPDATE uss.check_ins SET time_source='server',offline_operation_id=NULL WHERE offline_operation_id=$1",[op]),/immutable/);
  const n=await register(ev.id);
  await assert.rejects(query("INSERT INTO uss.check_ins(event_id,registration_id,checked_in_by,crew_credential,time_source,offline_operation_id) VALUES($1,$2,$3,'member_card','offline_reported',gen_random_uuid())",[ev.id,n.reg,crew.id]),/only by its operation/);
  await assert.rejects(query("INSERT INTO uss.check_ins(event_id,registration_id,time_source) VALUES($1,$2,'offline_reported')",[ev.id,n.reg]));
  // Review fields may be set once, on a review receipt only.
  const rv=randomUUID();await proc(crew.id,prep,device,rv,'member_card','USS-UNKNOWN-1');
  await query("UPDATE uss.offline_operation_receipts SET reviewed_by=$2,reviewed_at=now(),review_decision='not_attended',review_reason='Not on the list at gate' WHERE operation_id=$1",[rv,boss.id]);
  await assert.rejects(query("UPDATE uss.offline_operation_receipts SET review_decision='attended' WHERE operation_id=$1",[rv]),/append-only/);
});

test('retention: 30-day receipts without an open review, then empty preparations; report-only first',async()=>{
  const {crew,ev,device}=await scene(),asg=await one('SELECT version FROM uss.event_crew_assignments WHERE event_id=$1 AND account_id=$2',[ev.id,crew.id]);
  const oldPrep=await one(`INSERT INTO uss.offline_preparations(event_id,account_id,operator_ref,device_ref,assignment_version,opens_at,closes_at,run_ends_at,issued_at,expires_at,clock_offset_ms,status,closed_at)
    VALUES($1,$2,gen_random_uuid(),$3,$4,now()-interval '40 days',now()-interval '39 days',now()-interval '39 days',now()-interval '41 days',now()-interval '38 days',0,'closed',now()-interval '38 days') RETURNING id`,[ev.id,crew.id,device,asg.version]);
  const ins=(outcome,reason)=>query(`INSERT INTO uss.offline_operation_receipts(operation_id,preparation_id,event_id,account_id,payload_fingerprint,credential_kind,captured_at,received_at,sync_offset_ms,outcome,reason)
    VALUES(gen_random_uuid(),$1,$2,$3,sha256(gen_random_uuid()::text::bytea),'member_card',now()-interval '39 days',now()-interval '35 days',0,$4,$5)`,[oldPrep.id,ev.id,crew.id,outcome,reason]);
  await ins('REJECTED','EVENT_CANCELLED');await ins('REVIEW','UNKNOWN_CREDENTIAL');
  const dry=(await one("SELECT uss.purge_offline_receipts(true,'rehearsal-dry') AS r")).r;
  assert.equal(dry.receipts,1);assert.equal(dry.preparations,0,'an open review keeps its preparation');
  const real=(await one("SELECT uss.purge_offline_receipts(false,'rehearsal-real') AS r")).r;assert.equal(real.receipts,1);
  assert.equal((await query('SELECT outcome FROM uss.offline_operation_receipts WHERE preparation_id=$1',[oldPrep.id])).length,1);
  await query("UPDATE uss.offline_operation_receipts SET reviewed_by=$2,reviewed_at=now(),review_decision='not_attended',review_reason='Checked with event lead' WHERE preparation_id=$1",[oldPrep.id,boss.id]);
  const last=(await one("SELECT uss.purge_offline_receipts(false,'rehearsal-last') AS r")).r;assert.equal(last.receipts,1);assert.equal(last.preparations,1);
  assert.equal((await query('SELECT 1 FROM uss.offline_preparations WHERE id=$1',[oldPrep.id])).length,0);
  assert.equal((await query("SELECT 1 FROM uss.audit_logs WHERE action IN ('retention.offline_receipts_reported','retention.offline_receipts_purged')")).length,3);
  const crewReport=(await one("SELECT uss.purge_event_crew_history(true,'rehearsal-036') AS r")).r;assert.equal(typeof crewReport.assignments,'number','036 retention still runs');
});

test('erasure still runs for an account with preparations and receipts',async()=>{
  const {crew,ev,device,prep}=await scene(),m=await register(ev.id);
  await proc(crew.id,prep,device,randomUUID(),'member_card',m.card);
  const req=(await one("SELECT * FROM uss.request_account_deletion($1,ARRAY['member'],NULL,$2)",[crew.id,crew.email]));
  assert.equal(req.out_code,'OK');
  const d=await one("SELECT * FROM uss.decide_account_deletion($1,ARRAY['super_admin'],$2,'approve',$3,'Member asked for erasure')",[boss.id,req.out_data.id,req.out_data.version]);
  assert.equal(d.out_code,'OK');
  const x=await one('SELECT * FROM uss.execute_account_deletion($1,$2,$3)',[boss.id,req.out_data.id,d.out_data.version]);
  assert.equal(x.out_code,'OK');
  assert.equal((await one('SELECT status FROM uss.accounts WHERE id=$1',[crew.id])).status,'deactivated');
  assert.equal((await query('SELECT 1 FROM uss.offline_operation_receipts WHERE account_id=$1',[crew.id])).length,1,'receipts stay until retention');
});
