// Use the framework's generated bindings, but point Wrangler at TypeScript
// source so Durable Object RPC types do not become `any` through built JS.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const config=JSON.parse(readFileSync('dist/server/wrangler.json','utf8'));
config.main=resolve('worker.ts');
if(config.assets?.directory)config.assets.directory=resolve('dist/server',config.assets.directory);
mkdirSync('.wrangler',{recursive:true});
writeFileSync('.wrangler/types.source.json',JSON.stringify(config,null,2));
const result=spawnSync('node_modules/.bin/wrangler',['types','--config','.wrangler/types.source.json','--include-runtime=false'],{stdio:'inherit',env:{...process.env,WRANGLER_WRITE_LOGS:'false',WRANGLER_SEND_METRICS:'false'}});
process.exit(result.status??1);
