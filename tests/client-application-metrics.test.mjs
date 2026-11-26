import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync('lib/client-application-metrics.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Number,Map});
const row = {Status:'Under Review','Submitted at':'2026-11-10 17:16'};
const age = (record, today='2026-11-12') => JSON.parse(JSON.stringify(exports.applicationAge(record,today)));
test('waiting age counts calendar days across month/year/leap-day boundaries',()=>{
 assert.deepEqual(age(row),{kind:'waiting',days:2});
 assert.equal(age({...row,'Submitted at':'2026-11-12 23:59'}).days,0);
 assert.equal(age({...row,'Submitted at':'2025-12-31 23:59'},'2026-01-01').days,1);
 assert.equal(age({...row,'Submitted at':'2024-02-28 12:00'},'2024-03-01').days,2);
});
test('finished applications stop at completion; missing completion never accumulates',()=>{
 const closed = {...row,Status:'Approved','Completed at':'2026-11-11 18:00'};
 assert.deepEqual(age(closed),{kind:'completed',days:1});
 assert.deepEqual(age(closed,'2027-01-01'),{kind:'completed',days:1});
 for(const Status of ['Approved','Rejected','Recalled','Canceled']) assert.deepEqual(age({...row,Status}),{kind:'closed-missing',days:null});
 assert.deepEqual(age({...row,Status:'New future status'}),{kind:'unavailable',days:null});
});
test('Excel serials and displayed export dates use the same calendar-day basis',()=>{
 const serial=String(Date.parse('2026-11-10T17:16:00Z')/86400000+25569);
 assert.equal(age({...row,'Submitted at':serial}).days,2);
 assert.equal(age({...row,'Submitted at':'2026/11/10 17:16'}).days,2);
 assert.equal(age({...row,'Submitted at':'2026-11-10T23:00:00-05:00'}).days,2);
});
test('missing, invalid, reversed and future dates do not produce misleading ages',()=>{
 for(const submitted of ['', 'not a date','2026-02-30 12:00','2026-11-13 12:00']) assert.equal(age({...row,'Submitted at':submitted}).days,null);
 for(const completed of ['2026-11-09 12:00','2026-11-13 12:00']) assert.equal(age({...row,Status:'Rejected','Completed at':completed}).days,null);
});
test('all status counts reconcile, including recalled and previously unknown statuses',()=>{
 const records=['Under Review','Approved','Rejected','Recalled','Recalled','New status'].map(Status=>({Status}));
 const counts=exports.applicationStatusCounts(records);
 assert.equal(counts.reduce((sum,item)=>sum+item.count,0),records.length);
 assert.equal(counts.find(item=>item.status==='Recalled').count,2);
 assert.equal(counts.find(item=>item.status==='New status').count,1);
 assert.equal(exports.applicationStatusCounts([]).reduce((sum,item)=>sum+item.count,0),0);
});
test('age sorting compares numeric displayed durations and keeps unavailable values last in both directions',()=>{
 const records=[
  {...row,id:'unknown',Status:'Approved'},
  {...row,id:'short'},
  {...row,id:'long','Submitted at':'2026-11-01 10:00'},
  {...row,id:'zero',Status:'Approved','Completed at':'2026-11-10 18:00'},
  {...row,id:'closed',Status:'Rejected','Submitted at':'2026-10-01 12:00','Completed at':'2026-10-20 12:00'},
  {...row,id:'invalid','Submitted at':'invalid'}
 ];
 const sorted=order=>[...records].sort((a,b)=>exports.compareApplicationAge(a,b,'2026-11-12',order)).map(r=>r.id);
 assert.deepEqual(sorted('asc'),['zero','short','long','closed','unknown','invalid']);
 assert.deepEqual(sorted('desc'),['closed','long','short','zero','unknown','invalid']);
 assert.equal(exports.compareApplicationAge(row,{...row},'2026-11-12','asc'),0);
 assert.equal(records[0].id,'unknown');
});
