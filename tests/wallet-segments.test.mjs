import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";

for (const deployment of ["staging","production"]) test(deployment+" Wallet review lists require permission, wallet, export and matching batch",async()=>{
 const bundle=await build({entryPoints:["worker.ts"],bundle:true,write:false,platform:"node",format:"esm",
  define:{"process.env.NEXT_PUBLIC_DEPLOYMENT_ENV":JSON.stringify(deployment)},
  plugins:[{name:"fixture",setup(b){
   b.onResolve({filter:/security-http|vinext\/server|security-objects|api-clients|bd-scope/},args=>({path:args.path,namespace:"stub"}));
   b.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:`
    export const securityAccess=(req,env)=>env.access;
    export const UPaySecurityAccount={},UPayAccountDirectory={},clientResponse={},stagingBdDashboard={};
    export default {};`}));
  }}]});
 const worker=(await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].contents).toString("base64"))).default;
 const session={principal:{role:"admin",primary:true},platformAccess:"both",canExport:true};
 const base={environment:deployment,platform:"wallet",version:1};
 let reads=0;
 const env={SECURITY_ENVIRONMENT:deployment,access:session,DASHBOARD_SNAPSHOTS:{get:async key=>{
   reads++;
   return key.endsWith("segments:v1")?{...base,batch:"a",demo:true,groups:[[["DEMO-111111111111"]],[["DEMO-222222222222"]]]}:{...base,segments:{batch:"a",counts:[1,1]}};
 }}};
 const get=(query="group=0&batch=a")=>worker.fetch(new Request("https://test.local/api/wallet-segments?"+query),env);
 for(const patch of [{principal:null},{principal:{role:"admin",primary:false}},{principal:{role:"bd"}},{platformAccess:"business"},{canExport:false}]){
  env.access={...session,...patch};
  assert.equal((await get()).status,403);
 }
 env.access=session;
 env.SECURITY_ENVIRONMENT=deployment==="production"?"staging":"production";
 assert.equal((await get()).status,403);
 assert.equal(reads,0);
 env.SECURITY_ENVIRONMENT=deployment;
 assert.equal((await get("group=0&batch=b")).status,409);
 assert.equal((await get("group=5&batch=a")).status,400);
 env.access={...session,principal:{role:"admin",primary:false},viewLifecycle:true};
 const response=await get();
 assert.equal(response.status,200);
 assert.match(response.headers.get("cache-control"),/no-store/);
 assert.deepEqual(await response.json(),{rows:[["DEMO-111111111111"]],batch:"a"});
});
