// 039 Race Journey: schema rules (D01-D07) and the Race Hub month aggregate against the spec section 11 fixed fixture.
// Expected totals are written out by hand from the spec, never derived from the function under test. PGlite only.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {citext} from '@electric-sql/pglite/contrib/citext';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {migrate,loadMigrations} from '../scripts/database/migrations.mjs';
const pg=new PGlite({extensions:{citext,pgcrypto}});
const query=async(text,params=[])=>(await pg.query(text,params)).rows;
const one=async(text,params=[])=>(await query(text,params))[0];
const migrations=await loadMigrations(new URL('../database/migrations/',import.meta.url));
after(async()=>pg.close());

const account=async(roles=['member'])=>{
  const a=await one(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING id`,[randomUUID(),randomUUID()+'@example.test']);
  for(const r of roles)await query('INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2',[a.id,r]);
  return a.id;
};
const series=name=>one('INSERT INTO uss.race_series(canonical_name,normalized_name) VALUES($1,lower($1)) RETURNING id',[name]).then(r=>r.id);
const edition=(seriesId,date,status='published',label='2027')=>one('INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,status) VALUES($1,$2,$3,$4) RETURNING id',[seriesId,label,date,status]).then(r=>r.id);
const category=(ed,label,discipline,metres)=>one('INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m) VALUES($1,$2,$3,$4) RETURNING id',[ed,label,discipline,metres]).then(r=>r.id);
const entry=(acc,ed,cat,state='planning',interest=false)=>one(`INSERT INTO uss.race_entries(account_id,edition_id,category_id,state,target_kind,support_interest,withdrawn_at)
  VALUES($1,$2,$3,$4,'finish_only',$5,CASE WHEN $4='withdrawn' THEN now() END) RETURNING id`,[acc,ed,cat,state,interest]).then(r=>r.id);
const hub=(actor,month,discipline=null,state=null)=>one('SELECT uss.race_hub_month($1,$2,$3,$4) AS r',[actor,month,discipline,state]).then(r=>r.r);
const counts=r=>({editions:r.editions,uniqueRunners:r.uniqueRunners,entries:r.entries,registered:r.registered,uniqueRegistered:r.uniqueRegistered,planning:r.planning});

let staff,fx;
before(async()=>{
  await migrate({query,transaction:s=>pg.transaction(async tx=>{for(const q of s)await tx.query(q.text,q.params);})},migrations);
  staff=await account(['member','admin']);
  const [r1,r2,r3,r4,r5]=[await account(),await account(),await account(),await account(),await account()];
  const edA=await edition(await series('Trail Race A'),'2027-05-16'),edB=await edition(await series('Road Race B'),'2027-05-23');
  const edC=await edition(await series('Race C'),'2027-05-09','cancelled'),edD=await edition(await series('Race D'),null,'postponed');
  const a25=await category(edA,'25K','trail',25000),a50=await category(edA,'50K','trail',50000);
  const bHalf=await category(edB,'Half Marathon','road',21097.5),b10=await category(edB,'10K','road',10000),c10=await category(edC,'10K','road',10000);
  await category(edD,'10K','road',10000);
  const e1A=await entry(r1,edA,a25,'registered',true),e1B=await entry(r1,edB,bHalf,'registered',true);
  await entry(r2,edA,a50,'registered');await entry(r3,edA,a25,'planning');await entry(r4,edB,b10,'planning');
  await entry(r5,edA,a25,'withdrawn');await entry(r5,edC,c10,'registered');
  await query(`INSERT INTO uss.race_proposals(submitted_by,race_name,normalized_name,category_label,discipline,distance_m,target_kind)
    VALUES($1,'New Race','new race','10K','road',10000,'finish_only')`,[r4]);
  fx={r1,r2,r3,r4,r5,edA,edB,a25,a50,e1A,e1B};
});

test('039 is additive: both race switches start off and only a super admin can change one, with an audit row',async()=>{
  const s=(await one('SELECT uss.race_feature_state() AS s')).s;
  assert.deepEqual([s.race_journey.enabled,s.race_hub.enabled],[false,false]);
  assert.equal((await one("SELECT uss.set_race_feature($1,'race_hub',true,1,'Rehearsal only') AS r",[staff])).r.code,'RACE_SWITCH_FORBIDDEN');
  const boss=await account(['member','super_admin']);
  assert.equal((await one("SELECT uss.set_race_feature($1,'race_hub',true,7,'Rehearsal only') AS r",[boss])).r.code,'RACE_SWITCH_CONFLICT');
  assert.equal((await one("SELECT uss.set_race_feature($1,'nope',true,1,'Rehearsal only') AS r",[boss])).r.code,'RACE_SWITCH_INVALID');
  const on=(await one("SELECT uss.set_race_feature($1,'race_hub',true,1,'Rehearsal only') AS r",[boss])).r;
  assert.equal(on.code,'OK');assert.equal(on.version,2);
  assert.equal((await one("SELECT count(*)::int n FROM uss.audit_logs WHERE action='race.feature_changed' AND actor_account_id=$1",[boss])).n,1);
  assert.equal((await one("SELECT uss.set_race_feature($1,'race_hub',false,2,'Rehearsal done') AS r",[boss])).r.enabled,false);
  await assert.rejects(query("DELETE FROM uss.race_feature_switches"));
});

test('section 11 fixture: May, all eligible entries',async()=>{
  const r=await hub(staff,'2027-05-01');
  assert.equal(r.code,'OK');
  assert.deepEqual(counts(r),{editions:2,uniqueRunners:4,entries:5,registered:3,uniqueRegistered:2,planning:2});
  // Runner 1 is interested on both entries: 2 interest entries, 1 unique interested runner, and it is not sharing consent.
  assert.equal(r.supportEntries,2);assert.equal(r.uniqueSupport,1);
  // The review queue is separate from the cohort: one pending proposal and one postponed edition.
  assert.equal(r.pendingProposals,1);assert.equal(r.datesToReview,1);
});

test('section 11 fixture: Road and Trail filters',async()=>{
  assert.deepEqual(counts(await hub(staff,'2027-05-01','road')),{editions:1,uniqueRunners:2,entries:2,registered:1,uniqueRegistered:1,planning:1});
  assert.deepEqual(counts(await hub(staff,'2027-05-01','trail')),{editions:1,uniqueRunners:3,entries:3,registered:2,uniqueRegistered:2,planning:1});
  assert.deepEqual(counts(await hub(staff,'2027-05-01',null,'registered')),{editions:2,uniqueRunners:2,entries:3,registered:3,uniqueRegistered:2,planning:0});
});

test('section 11 fixture: empty next month is a real zero, not an error',async()=>{
  const r=await hub(staff,'2027-06-01');
  assert.equal(r.code,'OK');
  assert.deepEqual(counts(r),{editions:0,uniqueRunners:0,entries:0,registered:0,uniqueRegistered:0,planning:0});
});

test('Race Hub refuses members, bad months and unknown filters',async()=>{
  assert.equal((await hub(fx.r1,'2027-05-01')).code,'RACE_HUB_FORBIDDEN');
  assert.equal((await hub(staff,'2027-05-02')).code,'RACE_HUB_INVALID');
  assert.equal((await hub(staff,'2027-05-01','track')).code,'RACE_HUB_INVALID');
  assert.equal((await hub(staff,'2027-05-01',null,'withdrawn')).code,'RACE_HUB_INVALID');
});

test('D04: one active entry per edition; a withdrawn entry frees the edition',async()=>{
  await assert.rejects(entry(fx.r1,fx.edA,fx.a50,'planning'),/race_entries_one_active_per_edition/);
  await query("UPDATE uss.race_entries SET state='withdrawn',withdrawn_at=now() WHERE id=$1",[fx.e1A]);
  const moved=await entry(fx.r1,fx.edA,fx.a50,'planning');assert.ok(moved);
  // The edition count holds; runner 1 now counts as planning on Trail A.
  assert.deepEqual(counts(await hub(staff,'2027-05-01','trail')),{editions:1,uniqueRunners:3,entries:3,registered:1,uniqueRegistered:1,planning:2});
});

test('entries and targets reject invalid shapes; target history is append-only',async()=>{
  const acc=await account();
  await assert.rejects(query(`INSERT INTO uss.race_entries(account_id,edition_id,category_id,target_kind) VALUES($1,$2,$3,'duration')`,[acc,fx.edA,fx.a25]));
  await assert.rejects(query(`INSERT INTO uss.race_entries(account_id,edition_id,category_id,target_kind) VALUES($1,$2,$3,'finish_only')`,[acc,fx.edB,fx.a25]),/foreign key/);
  const rev=await one(`INSERT INTO uss.race_target_revisions(entry_id,target_kind,target_seconds,actor_account_id) VALUES($1,'duration',3600,$2) RETURNING id`,[fx.e1B,fx.r1]);
  await assert.rejects(query('UPDATE uss.race_target_revisions SET target_seconds=1 WHERE id=$1',[rev.id]));
  await assert.rejects(query('DELETE FROM uss.race_target_revisions WHERE id=$1',[rev.id]));
});

test('D02 sources: HTTPS only, Instagram host and path are exact, one owner per source',async()=>{
  const ok=(kind,url)=>one(`INSERT INTO uss.race_sources(edition_id,kind,original_url,normalized_url) VALUES($1,$2,$3,$3) RETURNING id`,[fx.edB,kind,url]);
  assert.ok(await ok('website','https://roadraceb.example/2027'));
  assert.ok(await ok('instagram','https://www.instagram.com/roadraceb/'));
  assert.ok(await ok('instagram','https://www.instagram.com/p/AbCdE123/'));
  await assert.rejects(ok('website','http://roadraceb.example/'));
  await assert.rejects(ok('website','https://user@roadraceb.example/'));
  await assert.rejects(ok('instagram','https://instagram.com.evil.example/roadraceb/'));
  await assert.rejects(ok('instagram','https://www.instagram.com/roadraceb/?igsh=x'));
  await assert.rejects(query(`INSERT INTO uss.race_sources(kind,original_url,normalized_url) VALUES('website','https://a.example/','https://a.example/')`));
});

test('D01: "no Instagram account" is an explicit state, never a fake handle',async()=>{
  const acc=await account();
  await query("INSERT INTO uss.member_race_preferences(account_id,instagram_state) VALUES($1,'no_account')",[acc]);
  await assert.rejects(query("INSERT INTO uss.member_race_preferences(account_id,instagram_state) VALUES($1,'none@fake')",[await account()]));
});

test('D07: a published edition needs a local date; postponed may wait for one',async()=>{
  const s=await series('Dateless');
  await assert.rejects(edition(s,null,'published','x'));
  assert.ok(await edition(s,null,'postponed','y'));
});

test('runtime grants: the app role cannot touch the switch row or rewrite target history, and can read the aggregate',async()=>{
  const {readFileSync}=await import('node:fs');
  await pg.exec('CREATE ROLE race_app_test NOLOGIN');
  await pg.exec(readFileSync('database/runtime-grants.sql','utf8').replaceAll(':"app_role"','"race_app_test"'));
  const rev=await one(`INSERT INTO uss.race_target_revisions(entry_id,target_kind,actor_account_id) VALUES($1,'finish_only',$2) RETURNING id`,[fx.e1B,fx.r1]);
  await pg.exec('SET ROLE race_app_test');
  try{
    await assert.rejects(query('SELECT * FROM uss.race_feature_switches'),e=>e.code==='42501');
    await assert.rejects(query("UPDATE uss.race_feature_switches SET enabled=true"),e=>e.code==='42501');
    await assert.rejects(query('UPDATE uss.race_target_revisions SET target_kind=target_kind WHERE id=$1',[rev.id]),e=>e.code==='42501');
    await assert.rejects(query('DELETE FROM uss.race_entries'),e=>e.code==='42501');
    assert.equal((await hub(staff,'2027-05-01')).code,'OK');
    assert.equal((await one('SELECT uss.race_feature_state() AS s')).s.race_journey.enabled,false);
  }finally{await pg.exec('RESET ROLE');}
});
