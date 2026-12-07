import test from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './frontend-loader.mjs';

// P0a: production signups failed as UNKNOWN_ERROR with nothing logged. Every failure and every silent
// "sign in to continue" exit must now say where it stopped, without PII, while public results stay unchanged.
const events=[];
const logger={logEvent:(level,event,context)=>events.push({level,event,context})};
const mocks={'./server':{},'./cutover-account':{},'./verification-actions':{},'./email-verification':{},'@/lib/observability/logger':logger};
const {executeAuthFlow,failureDiagnostic}=loader(mocks)('lib/auth/flow-service.ts');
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
  const neutral={state:'verification_required',email:registration.email,requiresSignIn:true,emailStatus:'sent'};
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
  await assert.rejects(assertIdentityCutoverSafe('reserved-provider',reserved),e=>e.code==='MEMBERSHIP_SETUP_PENDING');
  await assertIdentityCutoverSafe('someone-else',reserved);
  accountRows=[{id:'created-by-maintenance'}];
  await assertIdentityCutoverSafe('reserved-provider',reserved);
  assert.equal(isReservedProviderIdentity('reserved-provider',new Set()),false);
  assert.ok(RESERVED_PROVIDER_IDENTITY_HASHES instanceof Set);
  for(const value of RESERVED_PROVIDER_IDENTITY_HASHES)assert.match(value,/^[0-9a-f]{64}$/);
});

// P0a hotfix: production UNKNOWN_ERROR lines carried no origin. Every UNKNOWN_ERROR now has a diagnostic (path, raw code
// shape, HTTP status) that runAuthOperation logs on the same auth.failure line as the requestId.
test('unmapped provider codes on signup and login yield UNKNOWN_ERROR with the raw code, path and status attached',async()=>{
  for(const [operation,values,extra,path] of [
    ['register',registration,{signup:async()=>({error:{code:'SOME_FUTURE_CODE',status:400,message:'x'}})},'provider_signup'],
    ['register',registration,{signup:async()=>({error:{code:'INVALID_ORIGIN',status:403}})},'provider_signup'],
    ['login',credentials,{login:async()=>({error:{code:'FAILED_TO_GET_SESSION',status:500}})},'provider_login'],
  ]){
    const result=await executeAuthFlow(operation,form(values),undefined,deps(extra));
    assert.deepEqual(result,{state:'error',code:'UNKNOWN_ERROR'});
    const d=failureDiagnostic(result);
    assert.equal(d.path,path);assert.equal(d.rawCodeType,'string');assert.match(d.rawCode,/^[A-Z_]+$/);assert.equal(typeof d.status,'number');
  }
});
test('a non-identifier provider code (message-like, may hold an email) is reduced to kind and length; non-strings to type',async()=>{
  const text=await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>({error:{code:'user member@example.test exists',status:422}})}));
  assert.equal(text.code,'UNKNOWN_ERROR');
  assert.deepEqual(failureDiagnostic(text),{path:'provider_signup',rawCodeType:'string',rawCode:'non-identifier(len=31)',status:422});
  const numeric=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>({error:{code:1234,status:400}})}));
  assert.deepEqual(failureDiagnostic(numeric),{path:'provider_login',rawCodeType:'number',rawCode:'1234',status:400});
  const object=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>({error:{code:{nested:true},status:400}})}));
  assert.deepEqual(failureDiagnostic(object),{path:'provider_login',rawCodeType:'object',status:400});
});
test('mapped provider results are unchanged; a missing code is AUTH_UNAVAILABLE with its status; 429 stays RATE_LIMITED',async()=>{
  const wrong=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>({error:{code:'INVALID_EMAIL_OR_PASSWORD',status:401}})}));
  assert.deepEqual(wrong,{state:'error',code:'INVALID_CREDENTIALS'});
  const missing=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>({error:{status:502}})}));
  assert.deepEqual(missing,{state:'error',code:'AUTH_UNAVAILABLE'});assert.deepEqual(failureDiagnostic(missing),{path:'provider_login',rawCodeType:'undefined',status:502});
  const limited=await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>({error:{code:'X',status:429}})}));
  assert.equal(limited.code,'RATE_LIMITED');
});
test('an unknown thrown code (SQLSTATE) is located by exception path; the reserved identity gets the neutral setup message',async()=>{
  const result=await executeAuthFlow('register',form(registration),undefined,deps({account:async()=>{throw sqlError();}}));
  assert.deepEqual(failureDiagnostic(result),{path:'exception:account',rawCodeType:'string',rawCode:'42501'});
  const pendingSetup=await executeAuthFlow('login',form(credentials),undefined,deps({account:async()=>{throw Object.assign(new Error('MEMBERSHIP_SETUP_PENDING'),{name:'AccountError',code:'MEMBERSHIP_SETUP_PENDING'});}}));
  assert.deepEqual(pendingSetup,{state:'error',code:'MEMBERSHIP_SETUP_PENDING'});
  const {authMessages}=loader({})('lib/auth/auth-errors.ts');
  assert.equal(authMessages.MEMBERSHIP_SETUP_PENDING,"We're setting up your membership. USS will email you.");
});
test('auth.failure carries the diagnostic through redaction without PII',async()=>{
  const result=await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>({error:{code:'ANOTHER_FUTURE_CODE',status:400}})}));
  const line=JSON.stringify(redactLogValue({operation:'register',code:result.code,diagnostic:failureDiagnostic(result)}));
  assert.match(line,/"path":"provider_signup"/);assert.match(line,/"rawCode":"ANOTHER_FUTURE_CODE"/);assert.match(line,/"status":400/);
  const source=(await import('node:fs')).readFileSync('lib/auth/flow-actions.ts','utf8');
  assert.ok(source.includes('failureDiagnostic(result)'));assert.ok(source.includes('diagnostic ? { diagnostic }'));
});
