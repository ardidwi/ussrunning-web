// 037 member sessions: session cutoff, status-change expiry and the admin idle clock. PGlite only.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {citext} from '@electric-sql/pglite/contrib/citext';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {migrate,loadMigrations} from '../scripts/database/migrations.mjs';
const pg=new PGlite({extensions:{citext,pgcrypto}});
const query=async(text,params=[])=>(await pg.query(text,params)).rows;
const migrations=await loadMigrations(new URL('../database/migrations/',import.meta.url));
before(async()=>{await migrate({query,transaction:s=>pg.transaction(async tx=>{for(const q of s)await tx.query(q.text,q.params);})},migrations);});
after(async()=>pg.close());
const account=async(status='active')=>(await query(`INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at)
  VALUES($1,$2,$3,CASE WHEN $3='pending_verification' THEN NULL ELSE now() END) RETURNING *`,[randomUUID(),randomUUID()+'@example.test',status]))[0];
const epoch=async id=>(await query('SELECT valid_after,reason FROM uss.account_session_epochs WHERE account_id=$1',[id]))[0];

test('037 is additive: accounts rows, versions and columns are untouched by the new objects',async()=>{
 const cols=await query("SELECT column_name FROM information_schema.columns WHERE table_schema='uss' AND table_name='accounts' AND column_name ILIKE '%session%'");
 assert.equal(cols.length,0);
 const a=await account();
 const [r]=await query('SELECT * FROM uss.revoke_account_sessions($1,$1,NULL)',[a.id]);
 assert.equal(r.code,'OK');
 assert.equal((await query('SELECT version FROM uss.accounts WHERE id=$1',[a.id]))[0].version,a.version,'sign out all never bumps the account version');
});

const superAdmin=async()=>{const a=await account();await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='super_admin'",[a.id]);return a;};
const revoke=(actor,target,reason=null)=>query('SELECT * FROM uss.revoke_account_sessions($1,$2,$3)',[actor,target,reason]).then(r=>r[0]);
const audits=id=>query("SELECT actor_account_id,change_summary FROM uss.audit_logs WHERE action='session.revoked_all' AND entity_id=$1 ORDER BY created_at",[id]);

test('own sign out all devices: cutoff set, one audit row (self, time only)',async()=>{
 const a=await account();
 const r=await revoke(a.id,a.id);
 assert.equal(r.code,'OK');
 const e=await epoch(a.id);assert.equal(e.reason,'sign_out_all');assert.equal(+e.valid_after,+r.valid_after);
 const rows=await audits(a.id);assert.equal(rows.length,1);assert.equal(rows[0].actor_account_id,a.id);
 assert.deepEqual(Object.keys(rows[0].change_summary).sort(),['initiatedBy','validAfter']);assert.equal(rows[0].change_summary.initiatedBy,'self');
 assert.ok(+(await revoke(a.id,a.id)).valid_after>=+r.valid_after,'a second sign out moves the cutoff forward');
 assert.equal((await revoke(a.id,a.id,'not allowed')).code,'SESSION_INVALID','own sign out takes no reason');
 {const s=(await account('suspended')).id;assert.equal((await revoke(s,s)).code,'SESSION_ACCOUNT_UNAVAILABLE');}
 {const ghost=randomUUID();assert.equal((await revoke(ghost,ghost)).code,'SESSION_ACCOUNT_UNAVAILABLE');}
});

test('admin-initiated sign out all: super admins only, reason required, audited as admin with no email',async()=>{
 const sa=await superAdmin(),plain=await account(),target=await account();
 assert.equal((await revoke(plain.id,target.id,'lost phone reported')).code,'SESSION_FORBIDDEN');
 assert.equal((await revoke(sa.id,target.id)).code,'SESSION_INVALID');
 assert.equal((await revoke(sa.id,target.id,'no')).code,'SESSION_INVALID');
 assert.equal((await revoke(sa.id,target.id,'<b>x</b> bad')).code,'SESSION_INVALID');
 assert.equal(await epoch(target.id),undefined,'refused calls change nothing');
 assert.equal((await revoke(sa.id,target.id,'lost phone reported')).code,'OK');
 const rows=await audits(target.id);assert.equal(rows.length,1);assert.equal(rows[0].actor_account_id,sa.id);
 assert.deepEqual(rows[0].change_summary.initiatedBy,'admin');assert.equal(rows[0].change_summary.reason,'lost phone reported');
 assert.ok(!JSON.stringify(rows[0]).includes('@'),'no email in the audit row');
 assert.equal((await revoke(sa.id,randomUUID(),'missing account')).code,'SESSION_ACCOUNT_UNAVAILABLE');
});

test('suspend, deactivate and reactivate end sessions; first activation after email verification does not',async()=>{
 const p=await account('pending_verification');
 await query("UPDATE uss.accounts SET status='active',email_verified_at=now() WHERE id=$1",[p.id]);
 assert.equal(await epoch(p.id),undefined,'verification keeps the new member signed in');
 const a=await account();
 await query("UPDATE uss.accounts SET status='suspended' WHERE id=$1",[a.id]);
 const e1=await epoch(a.id);assert.equal(e1.reason,'status_change');
 await query("UPDATE uss.accounts SET display_name='x' WHERE id=$1",[a.id]);
 assert.equal(+(await epoch(a.id)).valid_after,+e1.valid_after,'other edits do not move the cutoff');
 await query("UPDATE uss.accounts SET status='active' WHERE id=$1",[a.id]);
 assert.ok(+(await epoch(a.id)).valid_after>+e1.valid_after,'reactivation does not revive old sessions');
 const d=await account();
 await query("UPDATE uss.accounts SET status='deactivated' WHERE id=$1",[d.id]);
 assert.equal((await epoch(d.id)).reason,'status_change');
});

test('admin idle clock: OK while active, IDLE after 2 hours, per session start, bad input refused',async()=>{
 const a=await account(),started=new Date(Date.now()-3*3600e3).toISOString();
 const touch=(s=started)=>query('SELECT uss.touch_admin_session($1,$2) AS c',[a.id,s]).then(r=>r[0].c);
 assert.equal(await touch(),'OK');
 assert.equal(await touch(),'OK');
 await query("UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '119 minutes' WHERE account_id=$1",[a.id]);
 assert.equal(await touch(),'OK');
 const seen=(await query('SELECT last_seen_at FROM uss.admin_session_activity WHERE account_id=$1',[a.id]))[0].last_seen_at;
 assert.ok(Date.now()-+seen<60e3,'activity after more than 5 minutes moves last seen');
 await query("UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '121 minutes' WHERE account_id=$1",[a.id]);
 assert.equal(await touch(),'IDLE');
 assert.equal(await touch(),'IDLE','stays idle until that session signs out');
 assert.equal(await touch(new Date().toISOString()),'OK','a new sign-in starts a fresh clock');
 assert.equal(await touch(new Date(Date.now()+3600e3).toISOString()),'SESSION_INVALID');
 assert.equal((await query('SELECT uss.touch_admin_session(NULL,now()) AS c'))[0].c,'SESSION_INVALID');
 await query("UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '2 days' WHERE account_id=$1 AND session_started_at=$2",[a.id,started]);
 await touch(new Date(Date.now()-1000).toISOString());
 assert.equal((await query('SELECT count(*)::int n FROM uss.admin_session_activity WHERE account_id=$1 AND session_started_at=$2',[a.id,started]))[0].n,0,'rows older than a day are cleared');
});

test('idle clock writes at most once a minute per account across its sessions',async()=>{
 const a=await account(),s1=new Date(Date.now()-600e3).toISOString(),s2=new Date(Date.now()-500e3).toISOString();
 const touch=s=>query('SELECT uss.touch_admin_session($1,$2) AS c',[a.id,s]).then(r=>r[0].c);
 await touch(s1);await touch(s2);
 await query("UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '10 minutes' WHERE account_id=$1 AND session_started_at=$2",[a.id,s1]);
 await query("UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '30 seconds' WHERE account_id=$1 AND session_started_at=$2",[a.id,s2]);
 assert.equal(await touch(s1),'OK');
 const seen=(await query('SELECT last_seen_at FROM uss.admin_session_activity WHERE account_id=$1 AND session_started_at=$2',[a.id,s1]))[0].last_seen_at;
 assert.ok(Date.now()-+seen>=9*60e3,'no write: the account was written under a minute ago');
 await query("UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '2 minutes' WHERE account_id=$1 AND session_started_at=$2",[a.id,s2]);
 assert.equal(await touch(s1),'OK');
 const after=(await query('SELECT last_seen_at FROM uss.admin_session_activity WHERE account_id=$1 AND session_started_at=$2',[a.id,s1]))[0].last_seen_at;
 assert.ok(Date.now()-+after<60e3,'writes again once the minute has passed');
});
