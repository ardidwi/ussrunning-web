import {completeMemberFixture} from './member-identity-fixtures.mjs';
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import vm from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {citext} from '@electric-sql/pglite/contrib/citext';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {migrate,loadMigrations} from '../scripts/database/migrations.mjs';
const require=createRequire(import.meta.url),ts=require('typescript'),pg=new PGlite({extensions:{citext,pgcrypto}});
let current=null,race=null,failDb=false;const traces=[];
const key1=randomBytes(32).toString('hex'),key2=randomBytes(32).toString('hex');
process.env.EVENT_PASS_TOKEN_KEYS=JSON.stringify({first:key1,second:key2});process.env.EVENT_PASS_TOKEN_KEY_ID='first';
const query=async(text,params=[])=>{if(failDb)throw Error('PRIVATE EMAIL TOKEN SQL');return(await pg.query(text,params)).rows;};
const sql={query:(text,params=[])=>({text,params}),transaction:(statements,opts)=>{assert.equal(opts.isolationLevel,'ReadCommitted');if(failDb)throw Error('PRIVATE EMAIL TOKEN SQL');traces.push(statements);return pg.transaction(async tx=>{const results=[];for(let i=0;i<statements.length;i++){if(i===4&&race){const fn=race;race=null;await fn(tx);}results.push((await tx.query(statements[i].text,statements[i].params)).rows);}return results;});}};
const modules=new Map();function load(file){file=resolve(file);if(modules.has(file))return modules.get(file).exports;const m={exports:{}};modules.set(file,m);const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const req=s=>{if(s==='server-only')return{};if(s==='@/lib/db')return{query,getSql:()=>sql};if(s==='./account-provisioning')return{getCurrentAccount:async()=>current};if(s.startsWith('@/'))return load(resolve(s.slice(2)+'.ts'));if(s.startsWith('.'))return load(resolve(dirname(file),s+'.ts'));return require(s);};vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:file})(req,m,m.exports);return m.exports;}

// D4.2: the Event Pass check-in result shows the authorized member's name and an approved private
// photo through the existing member-avatar signing (<=300s). Storage is a local fake; no network.
const real = load('lib/member/avatar-storage.ts');
let storageMode = 'ok'; const signRequests = [];
const fakeStorage = { id: 'memory-test', put: async () => {}, deliveryUrl: async (key, visibility, options) => {
  signRequests.push({ key, visibility, options });
  if (storageMode === 'throw') throw Error('PRIVATE STORAGE SECRET');
  if (storageMode === 'long') return 'https://private.example.test/' + key + '?X-Amz-Expires=900&X-Amz-Signature=abc';
  if (storageMode === 'http') return 'http://private.example.test/' + key + '?X-Amz-Expires=300';
  return 'https://private.example.test/' + key + '?X-Amz-Expires=' + options.maxAgeSeconds + '&X-Amz-Signature=abc';
} };
modules.get(resolve('lib/member/avatar-storage.ts')).exports = { ...real, signedAvatar: avatar => real.signedAvatar(avatar, fakeStorage) };
const scanApi = load('lib/checkin/check-in-actions.ts'), api = load('lib/passes/pass-actions.ts');
const migrations = await loadMigrations(new URL('../database/migrations/', import.meta.url));
before(async () => migrate({ query, transaction: s => pg.transaction(async tx => { for (const q of s) await tx.query(q.text, q.params); }) }, migrations));
after(async () => pg.close());
const member = async (status = 'active', role = 'member') => { const a = (await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at,display_name) VALUES($1,$2,$3,CASE WHEN $3='active' THEN now() END,'Synthetic Runner') RETURNING *", [randomUUID(), randomUUID() + '@example.com', status]))[0]; await query('INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2', [a.id, role]); if (status === 'active') await completeMemberFixture(query, a.id); return { id: a.id, status: a.status, emailVerifiedAt: a.email_verified_at, email: a.email }; };
async function scanFixture({ issuePass = true } = {}) {
  const owner = await member(); current = owner;
  const e = (await query("INSERT INTO uss.events(slug,title,starts_at,ends_at,status,checkin_enabled,checkin_opens_at,checkin_closes_at) VALUES($1,'Identity Run',now()+interval '2 days',now()+interval '3 days','registration_open',true,now()-interval '1 hour',now()+interval '1 day') RETURNING id", [randomUUID()]))[0];
  const r = (await query("INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed') RETURNING id", [e.id, owner.id]))[0];
  const issued = issuePass ? await api.issueCurrentEventPass({ eventId: e.id, registrationId: r.id }) : null;
  if (issued) assert.equal(issued.ok, true, JSON.stringify(issued));
  const staff = await member('active', 'admin'); current = staff;
  return { owner, e, r, p: issued?.data, staff };
}
const scan = f => scanApi.scanEventPass({ eventId: f.e.id, value: f.p.barcode.value });
const photoOf = async owner => (await query('SELECT m.* FROM uss.member_profiles p JOIN uss.media_assets m ON m.id=p.avatar_media_id WHERE p.account_id=$1', [owner.id]))[0];

test('status reconciles a Member Card or USS ID without issuing a pass or creating attendance', async () => {
  const f = await scanFixture({ issuePass: false });
  const { barcode_value: card, n } = (await query(
    'SELECT barcode_value,member_number::text AS n FROM uss.accounts WHERE id=$1', [f.owner.id],
  ))[0];
  const memberId = 'USS-' + n.padStart(6, '0');
  const records = async () => (await query(`SELECT
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM uss.event_registrations r WHERE r.event_id=$1) registrations,
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM uss.event_passes p WHERE p.event_id=$1) passes,
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM uss.check_ins c WHERE c.event_id=$1) attendance`, [f.e.id]))[0];
  const before = await records();
  const signCount = signRequests.length;
  const read = value => scanApi.readCheckInStatus({ eventId: f.e.id, value });

  for (const credential of [card, memberId]) {
    assert.deepEqual(await read(credential), {
      ok: true, eventId: f.e.id, attendance: { state: 'not_checked_in', retryAllowed: true },
    });
  }
  assert.deepEqual(await records(), before);
  assert.equal(signRequests.length, signCount);
  assert.equal((await query("SELECT count(*)::int n FROM uss.audit_logs WHERE action='check_in.status_checked' AND entity_id=$1 AND actor_account_id=$2", [f.e.id, f.staff.id]))[0].n, 2);

  const checked = await scanApi.scanEventPass({ eventId: f.e.id, value: card });
  assert.equal(checked.code, 'CHECK_IN_SUCCESS');
  await query("UPDATE uss.events SET checkin_enabled=false WHERE id=$1", [f.e.id]);
  const recorded = await records();
  const original = { ok: true, eventId: f.e.id, attendance: {
    state: 'checked_in', checkedInAt: checked.data.checkIn.checkedInAt,
  } };
  assert.deepEqual(await read(memberId), original);
  assert.deepEqual(await records(), recorded);
  assert.equal(signRequests.length, signCount + 1);
});

test('status is event-scoped, permission-checked and uses the existing scan quota', async () => {
  const f = await scanFixture();
  const other = (await query("INSERT INTO uss.events(slug,title,starts_at,ends_at,status) VALUES($1,'Another run',now()+interval '2 days',now()+interval '3 days','registration_open') RETURNING id", [randomUUID()]))[0];
  const card = (await query('SELECT barcode_value FROM uss.accounts WHERE id=$1', [f.owner.id]))[0].barcode_value;
  const read = (value, eventId = f.e.id) => scanApi.readCheckInStatus({ eventId, value });

  assert.deepEqual(await read(card, other.id), {
    ok: true, eventId: other.id, attendance: { state: 'not_registered', walkInOffered: false },
  });
  assert.deepEqual(await read(f.p.barcode.value, other.id), { ok: false, code: 'PASS_INVALID' });
  assert.equal((await read(f.p.barcode.value)).attendance.state, 'not_checked_in');
  current = f.owner;
  assert.deepEqual(await read(card), { ok: false, code: 'FORBIDDEN' });
  current = f.staff;
  const oldLimit = process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;
  try {
    process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS = '1';
    const limited = await read(card);
    assert.equal(limited.code, 'CHECK_IN_RATE_LIMITED');
    assert.ok(limited.retryAfterSeconds >= 1);
    assert.equal((await scan(f)).code, 'CHECK_IN_RATE_LIMITED');
  } finally {
    if (oldLimit === undefined) delete process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS;
    else process.env.CHECK_IN_RATE_LIMIT_MAX_REQUESTS = oldLimit;
  }
  try {
    failDb = true;
    assert.deepEqual(await read(card), { ok: false, code: 'SERVER_ERROR' });
  } finally {
    failDb = false;
  }
});


test('authorized check-in shows name and an approved photo signed for at most 300 seconds', async () => {
  storageMode = 'ok'; signRequests.length = 0;
  const f = await scanFixture(), r = await scan(f);
  assert.equal(r.code, 'CHECK_IN_SUCCESS');
  const { member: m } = r.data, asset = await photoOf(f.owner);
  assert.equal(m.displayName, 'Synthetic Runner');
  assert.equal(m.photo.id, asset.id);
  const url = new URL(m.photo.url);
  assert.equal(url.protocol, 'https:');
  assert.ok(Number(url.searchParams.get('X-Amz-Expires')) <= 300);
  assert.deepEqual(signRequests.map(x => [x.visibility, x.options.maxAgeSeconds]), [['private', 300]]);
  assert.deepEqual(Object.keys(m.photo).sort(), ['altText', 'height', 'id', 'url', 'width']);
  const json = JSON.stringify(r);
  for (const secret of [f.owner.email, f.owner.id, f.p.barcode.value, 'storageKey', 'memory-test']) assert.ok(!json.includes(secret), secret);
  // Duplicate scan re-signs a fresh short-lived URL instead of reusing a stored one.
  const again = await scan(f);
  assert.equal(again.code, 'ALREADY_CHECKED_IN');
  assert.ok(again.data.member.photo);
  assert.equal(signRequests.length, 2);
});

test('pending, rejected, foreign or deleted photos are never shown', async () => {
  storageMode = 'ok';
  for (const change of [
    "UPDATE uss.member_profiles SET avatar_status='pending_review' WHERE account_id=$1",
    "UPDATE uss.member_profiles SET avatar_status='rejected',avatar_rejection_reason='Face not visible',avatar_reviewed_by=account_id,avatar_reviewed_at=now() WHERE account_id=$1",
    "UPDATE uss.media_assets SET status='deleted' WHERE id=(SELECT avatar_media_id FROM uss.member_profiles WHERE account_id=$1)",
  ]) {
    const f = await scanFixture();
    await query(change, [f.owner.id]).catch(() => query(change.replace("'deleted'", "'archived'"), [f.owner.id]));
    const r = await scan(f);
    assert.ok(r.ok, change + ' ' + r.code);
    assert.equal(r.data.member.photo, null, change);
  }
  // A CMS (public-purpose) asset can never stand in for the member's identity photo.
  const f = await scanFixture();
  const cms = randomUUID();
  await query("INSERT INTO uss.media_assets(id,storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose,visibility) VALUES($1,'memory-test',$2,'image/webp',100,512,512,$3,'cms','public')", [cms, 'uss-media/' + cms + '.webp', f.staff.id]).catch(() => null);
  const r = await scan(f);
  assert.ok(!JSON.stringify(r).includes('uss-media/'));
});

test('storage failures, long-lived or insecure URLs degrade to the explicit no-photo state', async () => {
  for (const mode of ['throw', 'long', 'http']) {
    storageMode = mode;
    const f = await scanFixture(), r = await scan(f);
    assert.equal(r.code, 'CHECK_IN_SUCCESS', mode);
    assert.equal(r.data.member.photo, null, mode);
    assert.ok(!JSON.stringify(r).includes('PRIVATE STORAGE SECRET'));
  }
  storageMode = 'ok';
});

test('rejected or unauthorized scans carry no identity or photo', async () => {
  storageMode = 'ok'; signRequests.length = 0;
  const f = await scanFixture();
  current = f.owner;
  const forbidden = await scan(f);
  assert.equal(forbidden.ok, false);
  assert.ok(!('data' in forbidden));
  current = null;
  assert.equal((await scan(f)).ok, false);
  current = f.staff;
  await query("UPDATE uss.event_passes SET status='revoked',revoked_at=now(),revoked_reason='admin_revoked' WHERE id=$1", [f.p.id]);
  const revoked = await scan(f);
  assert.equal(revoked.code, 'PASS_REVOKED');
  assert.ok(!('data' in revoked));
  assert.equal(signRequests.length, 0, 'nothing is signed for a rejected scan');
  // The Member Card resolves the same registration; its revoked pass is never re-issued and nothing is disclosed.
  const card = (await query('SELECT barcode_value FROM uss.accounts WHERE id=$1', [f.owner.id]))[0].barcode_value;
  const byCard = await scanApi.scanEventPass({ eventId: f.e.id, value: card });
  assert.equal(byCard.code, 'PASS_REVOKED');
  assert.ok(!('data' in byCard));
  assert.equal(signRequests.length, 0, 'nothing is signed for a rejected card scan');
});
