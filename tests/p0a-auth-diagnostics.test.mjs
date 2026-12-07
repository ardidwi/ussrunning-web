import test from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './frontend-loader.mjs';

// P0a: production signups failed as UNKNOWN_ERROR with nothing logged. Every failure and every silent
// "sign in to continue" exit must now say where it stopped, without PII, while public results stay unchanged.
const events=[];
const logger={logEvent:(level,event,context)=>events.push({level,event,context})};
const mocks={'./server':{},'./cutover-account':{},'./verification-actions':{},'./email-verification':{},'@/lib/observability/logger':logger};
const {executeAuthFlow}=loader(mocks)('lib/auth/flow-service.ts');
const {redactLogValue}=loader({})('lib/observability/redact.ts');
const pending={id:'server-id',email:'member@example.test',status:'pending_verification',emailVerifiedAt:null,memberId:'m',barcodeValue:'b'};
function deps(extra={}){return {configured:()=>true,login:async()=>({data:{user:{id:'provider'}}}),signup:async()=>({data:{user:{id:'provider'},token:'session'}}),account:async()=>pending,consent:async()=>{},resend:async()=>({ok:true,code:'VERIFICATION_ISSUED'}),verify:async()=>({ok:true,code:'VERIFICATION_SUCCESS'}),forgot:async()=>({data:{status:true}}),reset:async()=>({data:{status:true}}),...extra};}
function form(values){const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,String(v));return f;}
const credentials={email:pending.email,password:'safe-password-123'};
const registration={...credentials,confirmPassword:credentials.password,fullName:'Test Member',consent:true};
const sqlError=()=>Object.assign(new Error('permission denied for table accounts member@example.test'),{name:'NeonDbError',code:'42501'});
const last=name=>events.filter(e=>e.event===name).at(-1);

for(const [step,extra] of [
  ['consent',{consent:async()=>{throw sqlError();}}],
  ['account',{account:async()=>{throw sqlError();}}],
  ['provider_signup',{signup:async()=>{throw sqlError();}}],
])test(`register exception at ${step} is logged with step, class and SQLSTATE; public result unchanged`,async()=>{
  events.length=0;
  const result=await executeAuthFlow('register',form(registration),undefined,deps(extra));
  assert.deepEqual(result,{state:'error',code:'UNKNOWN_ERROR'});
  const logged=last('auth.flow_exception');
  assert.equal(logged.level,'error');assert.equal(logged.context.operation,'register');assert.equal(logged.context.step,step);assert.equal(logged.context.codeType,'string');
  const safe=JSON.stringify(redactLogValue(logged.context));
  assert.match(safe,/"code":"42501"/);assert.match(safe,/"error":"NeonDbError"/);
  assert.doesNotMatch(safe,/member@example|permission denied|safe-password/);
});

test('an error without a code keeps AUTH_UNAVAILABLE and logs codeType none',async()=>{
  events.length=0;
  const result=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>{throw new Error('socket hang up');}}));
  assert.equal(result.code,'AUTH_UNAVAILABLE');
  assert.equal(last('auth.flow_exception').context.step,'provider_login');assert.equal(last('auth.flow_exception').context.codeType,'none');
});

test('login: a thrown automatic send no longer fails the sign-in; member stays pending with VERIFICATION_UNAVAILABLE',async()=>{
  events.length=0;
  const result=await executeAuthFlow('login',form(credentials),undefined,deps({autoVerify:async()=>{throw sqlError();}}));
  assert.equal(result.state,'verification_required');assert.equal(result.verificationError,'AUTH_UNAVAILABLE');
  assert.equal(last('auth.flow_exception').context.step,'verification_send');
});

test('silent register exits stay indistinguishable to the visitor but log a reason (no email, no provider message)',async()=>{
  const neutral={state:'verification_required',email:registration.email,requiresSignIn:true};
  const cases=[
    ['existing_identity','info',{signup:async()=>({error:{code:'USER_ALREADY_EXISTS',message:'x'}})}],
    ['post_signup_signin_failed','warn',{signup:async()=>({data:{user:{id:'p'},token:null}}),login:async()=>({error:{code:'EMAIL_NOT_VERIFIED',status:403,message:'secret'}})}],
    ['no_session_account','warn',{account:async()=>null}],
  ];
  for(const [reason,level,extra] of cases){
    events.length=0;
    assert.deepEqual(await executeAuthFlow('register',form(registration),undefined,deps(extra)),neutral,reason);
    const logged=last('auth.register_outcome');
    assert.equal(logged.context.reason,reason);assert.equal(logged.level,level);
    assert.doesNotMatch(JSON.stringify(logged.context),/member@example|secret/);
    if(reason==='post_signup_signin_failed')assert.equal(logged.context.providerCode,'EMAIL_NOT_VERIFIED');
  }
});

test('a successful register logs no exception and no neutral outcome',async()=>{
  events.length=0;
  const result=await executeAuthFlow('register',form(registration),undefined,deps());
  assert.equal(result.state,'verification_required');assert.equal(result.requiresSignIn,undefined);
  assert.equal(events.filter(e=>e.event==='auth.flow_exception'||e.event==='auth.register_outcome').length,0);
});

test('reserved provider identity is never auto-provisioned; once its account exists it signs in normally',async()=>{
  const {createHash}=await import('node:crypto');
  const reserved=new Set([createHash('sha256').update('reserved-provider').digest('hex')]);
  let accountRows=[];const seen=[];
  const {assertIdentityCutoverSafe,isReservedProviderIdentity,RESERVED_PROVIDER_IDENTITY_HASHES}=loader({'@/lib/db':{query:async text=>{seen.push(text);return text.includes('uss.accounts')?accountRows:text.includes('to_regclass')?[{present:null}]:[];}}})('lib/auth/legacy-cutover.ts');
  await assert.rejects(assertIdentityCutoverSafe('reserved-provider',reserved),e=>e.code==='ACCOUNT_NOT_PROVISIONED');
  await assertIdentityCutoverSafe('someone-else',reserved);
  accountRows=[{id:'created-by-maintenance'}];
  await assertIdentityCutoverSafe('reserved-provider',reserved);
  assert.equal(isReservedProviderIdentity('reserved-provider',new Set()),false);
  assert.ok(RESERVED_PROVIDER_IDENTITY_HASHES instanceof Set);
  for(const value of RESERVED_PROVIDER_IDENTITY_HASHES)assert.match(value,/^[0-9a-f]{64}$/);
});
