import test from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './frontend-loader.mjs';

// Production 2026-12-14: GET /admin/idle (reached by Back or a redirect, so no Origin and often no Referer) called
// Neon Auth /sign-out with an empty Origin and was refused with 403. Real SDK server, mocked next/headers.
const SESSION='__Secure-neon-auth.session_token';
function harness(requestHeaders){
  const jar=new Map([[SESSION,'tok']]);
  const store={getAll:()=>[...jar].map(([name,value])=>({name,value})),get:n=>jar.has(n)?{name:n,value:jar.get(n)}:undefined,set:(n,v)=>{jar.set(n,v);},delete:n=>{jar.delete(n);},has:n=>jar.has(n)};
  const head=new Headers(requestHeaders);
  return loader({'next/headers':{cookies:async()=>store,headers:async()=>head},'@neondatabase/auth/next/server':{createNeonAuth:()=>({handler:()=>'sdk-handler'})}})('lib/auth/server.ts');
}
async function withEnv(fn){
  const keys=['NEON_AUTH_BASE_URL','NEON_AUTH_COOKIE_SECRET','APP_BASE_URL'];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  const original=globalThis.fetch;const sent=[];
  process.env.NEON_AUTH_BASE_URL='https://auth.example.test/neondb/auth';process.env.NEON_AUTH_COOKIE_SECRET='test-only-cookie-secret-0000000000000000';
  delete process.env.APP_BASE_URL;
  globalThis.fetch=async(url,init)=>{sent.push({url:String(url),method:init?.method??'GET',origin:new Headers(init?.headers).get('origin')});return new Response(JSON.stringify({success:true}),{status:200,headers:{'content-type':'application/json'}});};
  try{await fn(sent);}finally{globalThis.fetch=original;for(const k of keys)if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}
}
const read=h=>name=>h[name]??null;

test('requestOrigin: browser Origin first, then a same-host Referer, then the request host, then APP_BASE_URL',()=>{
  const {requestOrigin}=harness({});
  assert.equal(requestOrigin(read({origin:'https://www.example.test',host:'www.example.test'})),'https://www.example.test');
  assert.equal(requestOrigin(read({referer:'https://www.example.test/admin?module=x',host:'www.example.test'})),'https://www.example.test');
  assert.equal(requestOrigin(read({referer:'https://elsewhere.example/page',host:'www.example.test'})),'https://www.example.test','a foreign Referer is not our origin');
  assert.equal(requestOrigin(read({origin:'null',host:'www.example.test','x-forwarded-proto':'https'})),'https://www.example.test');
  assert.equal(requestOrigin(read({'x-forwarded-host':'www.example.test','x-forwarded-proto':'https,http',host:'internal:1234'})),'https://www.example.test');
  assert.equal(requestOrigin(read({host:'localhost:3140'})),'http://localhost:3140');
  assert.equal(requestOrigin(read({}),'https://app.example.test/x'),'https://app.example.test');
  assert.equal(requestOrigin(read({}),undefined),'');
});

test('server-side sign-out from a navigation without Origin or Referer still sends our origin upstream',async()=>withEnv(async sent=>{
  const {getAuth}=harness({host:'www.example.test','x-forwarded-proto':'https',cookie:`${SESSION}=tok`});
  await getAuth().signOut();
  const call=sent.find(s=>s.url.includes('sign-out'));
  assert.ok(call,'sign-out called upstream');
  assert.equal(call.method,'POST');
  assert.equal(call.origin,'https://www.example.test');
}));

test('a server action keeps the browser Origin it was posted with',async()=>withEnv(async sent=>{
  const {getAuth}=harness({origin:'https://www.example.test',host:'www.example.test',cookie:`${SESSION}=tok`});
  await getAuth().signOut();
  assert.equal(sent.find(s=>s.url.includes('sign-out'))?.origin,'https://www.example.test');
}));
