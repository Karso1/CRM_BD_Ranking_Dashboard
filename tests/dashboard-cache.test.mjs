import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createHash,timingSafeEqual} from 'node:crypto';
import {test} from 'node:test';
const source=ts.transpileModule(fs.readFileSync(new URL('../app/api/dashboard/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const payload={environment:'staging',wallet:{periods:[{end:'2026-09-26'}]}};
function harness(cached, snapshots, deployment='staging',sourcePayload=payload,cacheOverrides={}){
 let fetches=0,stored;
 const exports={};
 const env={WALLET_SOURCE_URL:'https://example.test/source?key=valid',...(snapshots?{DASHBOARD_SNAPSHOTS:snapshots}:{})};
 const context=vm.createContext({exports,require:name=>name==='cloudflare:workers'?{env}:{createHash,timingSafeEqual},process:{env:{NEXT_PUBLIC_DEPLOYMENT_ENV:deployment}},URL,Request,Response,AbortSignal,Date,TextDecoder,Uint8Array,
  caches:{default:{match:async()=>cached?.clone(),delete:async()=>true,put:async(_,value)=>{stored=value},...cacheOverrides}},
  fetch:async()=>{fetches++;return Response.json(sourcePayload)}
 });vm.runInContext(source,context);
 return {read:(query,headers={})=>exports.GET(new Request(`https://example.test/api/dashboard?platform=wallet${query}`,{headers})),publish:(profiles,headers={Authorization:'Bearer valid'})=>exports.POST(new Request('https://example.test/api/dashboard?platform=wallet&refresh=1',{method:'POST',headers,body:JSON.stringify({profiles})})),fetches:()=>fetches,stored:()=>stored};
}

test('profile publication is authenticated, preserves blanks, and is returned with the snapshot',async()=>{
 let published;
 const snapshots={get:async()=>null,put:async(_,value)=>{published=JSON.parse(value)}};
 const h=harness(null,snapshots);
 const profiles=[{name:'Demo',owner:'BD',type:'代理商',email:'demo@example.test',cooperationStart:'2024-12-02 06:45'}, {name:'Blank',owner:'BD',type:'代理商',email:'',cooperationStart:''}];
 assert.equal((await h.publish(profiles,{})).status,401);assert.equal(h.fetches(),0);
 const result=await h.publish(profiles);
 assert.equal(result.status,200);assert.deepEqual((await result.json()).wallet.profiles,profiles);assert.deepEqual(published.wallet.profiles,profiles);
});

test('a KV outage still allows visitors to read live metrics',async()=>{
 const h=harness(null,{get:async()=>{throw new Error('temporary KV failure')},put:async()=>assert.fail('visitor must not publish')});
 assert.equal((await h.read('&cacheOnly=1')).status,204);
 assert.equal(h.fetches(),0);
 const response=await h.read('');
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).wallet,payload.wallet);
});

test('legacy publication cannot erase contacts when previous KV data is unreadable',async()=>{
 const h=harness(null,{get:async()=>{throw new Error('temporary KV failure')},put:async()=>assert.fail('must preserve previous contacts')});
 const response=await h.read('&refresh=1',{Authorization:'Bearer valid'});
 assert.equal(response.status,503);
 assert.match((await response.json()).error,/preserve/);
});

test('failed publication returns an explicit retryable error instead of success',async()=>{
 const h=harness(null,{get:async()=>null,put:async()=>{throw new Error('storage unavailable')}});
 const response=await h.publish([]);
 assert.equal(response.status,503);
 assert.match((await response.json()).error,/could not be confirmed/);
});

test('corrupt or unavailable source cache does not block a verified live read',async()=>{
 for(const h of [harness(new Response('broken json')),harness(null,undefined,'staging',payload,{match:async()=>{throw new Error('cache read failed')}}),harness(null,undefined,'staging',payload,{put:async()=>{throw new Error('cache write failed')}})]){
  const response=await h.read('');
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).wallet,payload.wallet);
  assert.equal(h.fetches(),1);
 }
});
test('invalid profiles never publish or fetch Google',async()=>{
 const h=harness(null,{get:async()=>null,put:async()=>assert.fail('write')});
 assert.equal((await h.publish([{name:'Demo'}])).status,400);assert.equal(h.fetches(),0);
});
test('legacy GET verification retains profiles, explicit empty list clears them',async()=>{
 const profiles=[{name:'Demo',owner:'BD',type:'代理商',email:'',cooperationStart:''}];
 let published;
 const h=harness(null,{get:async()=>({...payload,wallet:{...payload.wallet,profiles}}),put:async(_,value)=>{published=JSON.parse(value)}});
 await h.read('&refresh=1',{Authorization:'Bearer valid'});assert.deepEqual(published.wallet.profiles,profiles);
 await h.publish([]);assert.deepEqual(published.wallet.profiles,[]);
});
test('cold startup probe returns immediately without calling Google',async()=>{
 const h=harness();assert.equal((await h.read('&cacheOnly=1')).status,204);assert.equal(h.fetches(),0);
});
test('stale startup cache is usable immediately and requests a background refresh',async()=>{
 const h=harness(Response.json(payload,{headers:{'X-Validated-At':String(Date.now()-120000)}}));
 const response=await h.read('&cacheOnly=1');assert.equal(response.headers.get('X-Dashboard-Refresh'),'1');assert.equal(h.fetches(),0);assert.deepEqual((await response.json()).wallet,payload.wallet);
});
test('normal stale read updates the retained cache; forced reads always bypass it',async()=>{
 const h=harness(Response.json(payload,{headers:{'X-Validated-At':String(Date.now()-120000)}}));
 assert.equal((await h.read('')).status,200);assert.equal(h.fetches(),1);
 assert.equal(h.stored().headers.get('Cache-Control'),'public, max-age=86400');
 const fresh=harness(Response.json(payload,{headers:{'X-Validated-At':String(Date.now())}}));
 await fresh.read('');assert.equal(fresh.fetches(),0);await fresh.read('&refresh=1',{Authorization:'Bearer valid'});assert.equal(fresh.fetches(),1);
});

test('production rejects a fresh staging source cache and loads its own source',async()=>{
 const production={environment:'production',wallet:{periods:[{end:'2026-11-08'}]}};
 const h=harness(Response.json(payload,{headers:{'X-Validated-At':String(Date.now())}}),undefined,'production',production);
 const response=await h.read('');
 assert.equal(h.fetches(),1);
 assert.equal((await response.json()).wallet.periods[0].end,'2026-11-08');
});

test('production cache-only probe never relabels a staging source cache',async()=>{
 const h=harness(Response.json(payload,{headers:{'X-Validated-At':String(Date.now())}}),undefined,'production');
 assert.equal((await h.read('&cacheOnly=1')).status,204);
 assert.equal(h.fetches(),0);
});

test('published staging snapshot serves immediately without a Google request',async()=>{
 let requestedKey;
 const snapshots={get:async(key,options)=>{requestedKey=[key,options];return payload}};
 const h=harness(null,snapshots);
 const response=await h.read('&cacheOnly=1');
 assert.equal(response.status,200);assert.equal(requestedKey[0],'dashboard:wallet:latest');assert.equal(requestedKey[1].type,'json');
 assert.deepEqual((await response.json()).wallet,payload.wallet);assert.equal(h.fetches(),0);
});

test('authenticated pipeline refresh publishes the verified platform snapshot',async()=>{
 let published;
 const snapshots={get:async()=>null,put:async(key,value)=>{published={key,payload:JSON.parse(value)}}};
 const h=harness(null,snapshots);
 const response=await h.read('&refresh=1',{Authorization:'Bearer valid'});
 assert.equal(response.status,200);assert.equal(h.fetches(),1);
 assert.equal(published.key,'dashboard:wallet:latest');assert.deepEqual(published.payload.wallet,payload.wallet);
});

test('unauthenticated refresh cannot contact Google or publish a snapshot',async()=>{
 const h=harness(null,{get:async()=>null,put:async()=>assert.fail('unexpected snapshot write')});
 assert.equal((await h.read('&refresh=1')).status,401);assert.equal(h.fetches(),0);
});

test('production serves only its own published snapshot',async()=>{
 const productionPayload={environment:'production',wallet:{periods:[{end:'2026-09-26'}]}};
 let requestedKey;
 const snapshots={get:async(key)=>{requestedKey=key;return productionPayload}};
 const h=harness(null,snapshots,'production',productionPayload);
 const response=await h.read('&cacheOnly=1');
 assert.equal(response.status,200);assert.equal(requestedKey,'dashboard:wallet:latest');
 assert.equal((await response.json()).environment,'production');assert.equal(h.fetches(),0);
});

test('production pipeline refresh publishes a production-labelled snapshot',async()=>{
 const productionPayload={environment:'production',wallet:{periods:[{end:'2026-09-26'}]}};
 let published;
 const snapshots={get:async()=>null,put:async(key,value)=>{published={key,payload:JSON.parse(value)}}};
 const h=harness(null,snapshots,'production',productionPayload);
 const response=await h.read('&refresh=1',{Authorization:'Bearer valid'});
 assert.equal(response.status,200);assert.equal(h.fetches(),1);
 assert.equal(published.payload.environment,'production');
 assert.deepEqual(published.payload.wallet,productionPayload.wallet);
});
