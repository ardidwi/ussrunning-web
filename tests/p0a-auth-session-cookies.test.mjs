import test from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './frontend-loader.mjs';

// P0a root cause: the SDK's Next adapter sent the immutable request Cookie header upstream, so a session created
// earlier in the same server action (signUp/signIn) was invisible to getSession(). Real SDK server, mocked next/headers.
const SESSION='__Secure-neon-auth.session_token';
function harness(requestCookies){
  const jar=new Map(requestCookies.map(c=>[c.name,c.value]));
  const store={getAll:()=>[...jar].map(([name,value])=>({name,value})),get:n=>jar.has(n)?{name:n,value:jar.get(n)}:undefined,set:(n,v)=>{jar.set(n,v);}};
  const head=new Headers({origin:'https://www.example.test',cookie:requestCookies.map(c=>`${c.name}=${encodeURIComponent(c.value)}`).join('; ')});
  const {getAuth,serializeAuthCookies}=loader({'next/headers':{cookies:async()=>store,headers:async()=>head},'@neondatabase/auth/next/server':{createNeonAuth:()=>({handler:()=>'sdk-handler'})}})('lib/auth/server.ts');
  return {getAuth,serializeAuthCookies,store};
}
async function withEnv(fn){
  const saved={b:process.env.NEON_AUTH_BASE_URL,s:process.env.NEON_AUTH_COOKIE_SECRET};const original=globalThis.fetch;const sent=[];
  process.env.NEON_AUTH_BASE_URL='https://auth.example.test/neondb/auth';process.env.NEON_AUTH_COOKIE_SECRET='test-only-cookie-secret-0000000000000000';
  globalThis.fetch=async(url,init)=>{sent.push({url:String(url),cookie:new Headers(init?.headers).get('cookie')??''});return new Response(JSON.stringify(null),{status:200,headers:{'content-type':'application/json'}});};
  try{await fn(sent);}finally{globalThis.fetch=original;for(const [k,v] of [['NEON_AUTH_BASE_URL',saved.b],['NEON_AUTH_COOKIE_SECRET',saved.s]])if(v===undefined)delete process.env[k];else process.env[k]=v;}
}

test('getSession after an in-request sign-in sends the new session cookie upstream (was the stale request header)',async()=>withEnv(async sent=>{
  const {getAuth,store}=harness([]);
  store.set(SESSION,'new.token+sig/=');           // what signIn/signUp does through setCookie in the same action
  await getAuth().getSession();
  const call=sent.find(s=>s.url.includes('get-session'));
  assert.ok(call,'get-session called upstream');
  assert.match(call.cookie,new RegExp(SESSION.replace(/[.]/g,'\.')+'=new\.token%2Bsig%2F%3D'));
}));

test('only Neon Auth cookies are forwarded, URL-encoded like a request header; empty values dropped',async()=>{
  const {serializeAuthCookies}=harness([]);
  assert.equal(serializeAuthCookies([{name:'other',value:'x'},{name:SESSION,value:'a b'},{name:'__Secure-neon-auth.session_data',value:''}]),`${SESSION}=a%20b`);
});

test('route handler stays on the SDK Next integration',async()=>withEnv(async()=>{
  const {getAuth}=harness([]);
  assert.equal(getAuth().handler(),'sdk-handler');
}));
