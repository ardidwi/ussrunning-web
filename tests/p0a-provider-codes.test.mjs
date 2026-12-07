import test from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './frontend-loader.mjs';

// P0a hotfix: @neondatabase/auth turns Better Auth errors into lowercase codes (invalid_credentials, validation_failed,
// weak_password, ...). None were mapped, so every provider error reached members as UNKNOWN_ERROR. These tests feed the
// real SDK normaliser's output through the flow and pin each mapping and its UX rule.
const events=[];
const logger={logEvent:(level,event,context)=>events.push({level,event,context})};
const mocks={'./server':{},'./cutover-account':{},'./verification-actions':{},'./email-verification':{},'@/lib/observability/logger':logger};
const {executeAuthFlow,failureDiagnostic,classifyProviderError}=loader(mocks)('lib/auth/flow-service.ts');
const {normalizeAuthCode,authMessages}=loader({})('lib/auth/auth-errors.ts');
const sdk=await import('../node_modules/@neondatabase/auth/dist/better-auth-helpers-DHCiMdRW.mjs');
const normalizeBetterAuthError=Object.values(sdk).find(f=>typeof f==='function'&&f.toString().includes('BETTER_AUTH_ERROR_MAP'));
// Exactly what the SDK server API returns for an upstream non-2xx Better Auth response.
const sdkError=(status,code,message)=>{const e=normalizeBetterAuthError({status,statusText:'x',message,code,body:{code,message}});return {error:{code:e.code,status:e.status,message:e.message}};};

const pending={id:'server-id',email:'member@example.test',status:'pending_verification',emailVerifiedAt:null,memberId:'m',barcodeValue:'b'};
const deps=(extra={})=>({configured:()=>true,login:async()=>({data:{user:{id:'p'}}}),signup:async()=>({data:{user:{id:'p'},token:'s'}}),account:async()=>pending,consent:async()=>{},resend:async()=>({ok:true,code:'VERIFICATION_ISSUED'}),verify:async()=>({ok:true,code:'VERIFICATION_SUCCESS'}),forgot:async()=>({data:{status:true}}),reset:async()=>({data:{status:true}}),...extra});
const form=values=>{const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,String(v));return f;};
const credentials={email:pending.email,password:'safe-password-123'};
const registration={...credentials,confirmPassword:credentials.password,fullName:'Test Member',consent:true};
const neutral={state:'verification_required',email:registration.email,requiresSignIn:true,emailStatus:'sent'};

test('SDK normaliser output: every code we rely on is still produced (guards against an SDK upgrade changing them)',()=>{
  const cases=[[422,'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL','validation_failed'],[422,'USER_ALREADY_EXISTS','user_already_exists'],[400,'PASSWORD_COMPROMISED','validation_failed'],[400,'PASSWORD_TOO_SHORT','weak_password'],[400,'INVALID_EMAIL','email_address_invalid'],[403,'INVALID_ORIGIN','feature_not_supported'],[422,'FAILED_TO_CREATE_USER','internal_error'],[401,'INVALID_EMAIL_OR_PASSWORD','invalid_credentials'],[403,'EMAIL_NOT_VERIFIED','email_not_confirmed'],[429,undefined,'over_request_rate_limit']];
  for(const [status,code,expected] of cases)assert.equal(sdkError(status,code,'m').error.code,expected,String(code));
});

test('every SDK lowercase code maps to an existing message (none falls through to UNKNOWN_ERROR)',()=>{
  const map={invalid_credentials:'INVALID_CREDENTIALS',identity_not_found:'INVALID_CREDENTIALS',user_not_found:'INVALID_CREDENTIALS',email_not_confirmed:'EMAIL_NOT_VERIFIED',user_already_exists:'ACCOUNT_CONFLICT',email_exists:'ACCOUNT_CONFLICT',weak_password:'PASSWORD_REJECTED',validation_failed:'VALIDATION_ERROR',email_address_invalid:'VALIDATION_ERROR',over_request_rate_limit:'RATE_LIMITED',over_email_send_rate_limit:'RATE_LIMITED',session_expired:'UNAUTHENTICATED',session_not_found:'UNAUTHENTICATED',bad_jwt:'UNAUTHENTICATED',invalid_grant:'AUTH_UNAVAILABLE',bad_json:'AUTH_UNAVAILABLE',internal_error:'AUTH_UNAVAILABLE',unexpected_failure:'AUTH_UNAVAILABLE',unknown_error:'AUTH_UNAVAILABLE',feature_not_supported:'AUTH_UNAVAILABLE',not_implemented:'AUTH_UNAVAILABLE',PASSWORD_COMPROMISED:'PASSWORD_REJECTED',PASSWORD_TOO_SHORT:'PASSWORD_REJECTED',PASSWORD_TOO_LONG:'PASSWORD_REJECTED',INVALID_EMAIL:'VALIDATION_ERROR'};
  for(const [raw,code] of Object.entries(map)){assert.equal(normalizeAuthCode(raw),code,raw);assert.ok(authMessages[code],code);}
  assert.equal(normalizeAuthCode('bad_jwt',true),'RESET_INVALID');assert.equal(normalizeAuthCode('invalid_grant',true),'RESET_INVALID');
  assert.equal(normalizeAuthCode('session_expired',true),'RESET_EXPIRED');assert.equal(normalizeAuthCode('session_expired'),'UNAUTHENTICATED');
  assert.equal(authMessages.PASSWORD_REJECTED,'Choose a stronger password. This one is too common or has appeared in a data breach.');
});

test('register, existing email: neutral "check your inbox / sign in" for both SDK shapes (anti-enumeration kept)',async()=>{
  for(const response of [sdkError(422,'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL','User already exists. Use another email.'),sdkError(422,'USER_ALREADY_EXISTS','User already exists'),{error:{code:'email_exists',status:409,message:'x'}}]){
    events.length=0;
    assert.deepEqual(await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>response})),neutral);
    const logged=events.find(e=>e.event==='auth.register_outcome');
    assert.equal(logged.context.reason,'existing_identity');assert.doesNotMatch(JSON.stringify(logged.context),/member@example|Use another/);
  }
});

test('register, breached or weak password: PASSWORD_REJECTED (both SDK shapes); other validation_failed stays VALIDATION_ERROR',async()=>{
  for(const response of [sdkError(400,'PASSWORD_COMPROMISED','The password you entered has been compromised. Please choose a different password.'),sdkError(400,'PASSWORD_TOO_SHORT','Password too short')]){
    const result=await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>response}));
    assert.deepEqual(result,{state:'error',code:'PASSWORD_REJECTED'});
    assert.equal(failureDiagnostic(result).path,'provider_signup');assert.match(failureDiagnostic(result).rawCode,/^(validation_failed|weak_password)$/);
  }
  const other=await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>sdkError(400,undefined,'Something odd')}));
  assert.equal(other.code,'VALIDATION_ERROR');assert.equal(failureDiagnostic(other).rawCode,'validation_failed');
  const email=await executeAuthFlow('register',form(registration),undefined,deps({signup:async()=>sdkError(400,'INVALID_EMAIL','Invalid email')}));
  assert.equal(email.code,'VALIDATION_ERROR');
});

test('login: wrong password -> INVALID_CREDENTIALS; unverified -> EMAIL_NOT_VERIFIED (verification path); rate limit -> RATE_LIMITED',async()=>{
  assert.deepEqual(await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>sdkError(401,'INVALID_EMAIL_OR_PASSWORD','Invalid email or password')})),{state:'error',code:'INVALID_CREDENTIALS'});
  assert.deepEqual(await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>sdkError(403,'EMAIL_NOT_VERIFIED','Email not verified')})),{state:'error',code:'EMAIL_NOT_VERIFIED'});
  const limited=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>sdkError(429,undefined,'Too many requests')}));
  assert.equal(limited.code,'RATE_LIMITED');assert.deepEqual(failureDiagnostic(limited),{path:'provider_login',rawCodeType:'string',rawCode:'over_request_rate_limit',status:429});
  assert.equal((await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>sdkError(500,'FAILED_TO_CREATE_SESSION','x')}))).code,'AUTH_UNAVAILABLE');
});

test('forgot: an unknown email is indistinguishable (both code shapes); reset token errors map to reset messages',async()=>{
  const saved=process.env.APP_BASE_URL;process.env.APP_BASE_URL='https://ussrunning.com';
  try{
    for(const code of ['USER_NOT_FOUND','user_not_found'])
      assert.deepEqual(await executeAuthFlow('forgot',form({email:pending.email}),undefined,deps({forgot:async()=>({error:{code,status:404}})})),{state:'recovery_sent'},code);
  }finally{if(saved===undefined)delete process.env.APP_BASE_URL;else process.env.APP_BASE_URL=saved;}
  const resetForm=form({password:'new-safe-password-123',confirmPassword:'new-safe-password-123',token:'t'.repeat(40)});
  assert.deepEqual(await executeAuthFlow('reset',resetForm,undefined,deps({reset:async()=>sdkError(401,'INVALID_TOKEN','Invalid token')})),{state:'error',code:'RESET_INVALID'});
  const expired=form({password:'new-safe-password-123',confirmPassword:'new-safe-password-123',token:'t'.repeat(40)});
  assert.deepEqual(await executeAuthFlow('reset',expired,undefined,deps({reset:async()=>({error:{code:'session_expired',status:401}})})),{state:'error',code:'RESET_EXPIRED'});
});

test('a still-unmapped lowercase code is UNKNOWN_ERROR, logs auth.unmapped_code and keeps the raw-code diagnostic',async()=>{
  events.length=0;
  const result=await executeAuthFlow('login',form(credentials),undefined,deps({login:async()=>({error:{code:'brand_new_code',status:418,message:'secret member@example.test'}})}));
  assert.equal(result.code,'UNKNOWN_ERROR');
  assert.deepEqual(failureDiagnostic(result),{path:'provider_login',rawCodeType:'string',rawCode:'brand_new_code',status:418});
  assert.equal(events.find(e=>e.event==='auth.unmapped_code').context.providerCode,'brand_new_code');
  assert.doesNotMatch(JSON.stringify(events),/secret|member@example/);
});

test('classifier only reads the message for ambiguous codes',()=>{
  assert.equal(classifyProviderError({code:'invalid_credentials',message:'already exists'}),undefined);
  assert.equal(classifyProviderError({code:'validation_failed',message:'Password has appeared in a data breach'}),'password_rejected');
  assert.equal(classifyProviderError({code:'user_already_exists'}),'existing_identity');
});

test('rate limit copy: "Too many attempts. Wait N minutes" when the wait is known; generic otherwise',()=>{
  const {rateLimitMessage}=loader({})('lib/auth/auth-errors.ts');
  assert.equal(rateLimitMessage(2173),'Too many attempts. Wait 37 minutes and try again.');
  assert.equal(rateLimitMessage(30),'Too many attempts. Wait 1 minute and try again.');
  assert.equal(rateLimitMessage(undefined),undefined);assert.equal(authMessages.RATE_LIMITED,'Too many attempts. Wait a few minutes and try again.');
});
