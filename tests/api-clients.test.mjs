import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync('lib/api-clients.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Request,Response,URL,JSON,Map,Set,TextDecoder,Date,Error});
const row={'Request No.':'001',Status:'Under Review','Legal Entity Name':'Test Company'};
test('reject duplicate, missing and invalid fields',()=>{
 assert.throws(()=>exports.validateClients([row,row]),/Duplicate/);
 assert.throws(()=>exports.validateClients([{Status:'Approved'}]),/Required/);
 assert.throws(()=>exports.validateClients([{...row,Extra:123}]),/Invalid field/);
});
test('import updates same application and keeps records outside current export with backup',async()=>{
 const old={records:[row, {...row,'Request No.':'002'}],updatedAt:'old',source:'old'};
 const writes=new Map();const store={get:async()=>old,put:async(k,v)=>writes.set(k,JSON.parse(v))};
 const response=await exports.clientResponse(new Request('https://test/api/api-clients',{method:'POST',headers:{Origin:'https://test'},body:JSON.stringify({records:[{...row,Status:'Approved'}],source:'test.xlsx'})}),store);
 assert.equal(response.status,200);const result=await response.json();assert.equal(result.records.length,2);assert.equal(result.records[0].Status,'Approved');assert.equal(writes.get(exports.CLIENT_KEY+':previous').updatedAt,'old');
});
test('cross-origin writes are rejected',async()=>{
 const response=await exports.clientResponse(new Request('https://test/api/api-clients',{method:'POST',headers:{Origin:'https://other'}}),{});
 assert.equal(response.status,403);
});
test('storage failures are retryable service errors, not invalid Excel errors',async()=>{
 const unavailable={get:async()=>{throw new Error('internal storage details')},put:async()=>assert.fail('must not overwrite unreadable data')};
 const read=await exports.clientResponse(new Request('https://test/api/api-clients'),unavailable);
 assert.equal(read.status,503);
 assert.doesNotMatch(await read.text(),/internal storage details/);
 const request=()=>new Request('https://test/api/api-clients',{method:'POST',headers:{Origin:'https://test'},body:JSON.stringify({records:[row]})});
 const write=await exports.clientResponse(request(),unavailable);
 assert.equal(write.status,503);
 assert.match((await write.json()).error,/Refresh/);
 let primaryWrites=0;
 const backupFailure={get:async()=>({records:[row],updatedAt:'old',source:'old'}),put:async key=>{
  if(key===exports.CLIENT_KEY)primaryWrites++;
  throw new Error('backup failure');
 }};
 assert.equal((await exports.clientResponse(request(),backupFailure)).status,503);
 assert.equal(primaryWrites,0);
});
test('invalid imports fail before any storage access',async()=>{
 const request=new Request('https://test/api/api-clients',{method:'POST',headers:{Origin:'https://test'},body:'null'});
 const response=await exports.clientResponse(request,{get:async()=>assert.fail('invalid data must not access storage')});
 assert.equal(response.status,400);
});
test('spreadsheet imports reject duplicate headers rather than silently losing a column',()=>{
 assert.throws(()=>exports.clientsFromRows([['Request No.','Status','Legal Entity Name','Status'],['001','Approved','Company','Rejected']]),/unique/);
 assert.throws(()=>exports.clientsFromRows([['Request No.','','Legal Entity Name'],['001','Approved','Company']]),/non-empty/);
 const parsed=exports.clientsFromRows([[' Request No. ','Status','Legal Entity Name'],['001','Approved','Company'],[' ','','']]);
 assert.equal(parsed.length,1);assert.equal(parsed[0]['Request No.'],'001');
 assert.throws(()=>exports.validateClients([{...row,Status:'   '}]),/Required/);
});
