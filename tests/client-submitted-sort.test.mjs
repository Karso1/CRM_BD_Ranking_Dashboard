import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync('lib/client-submitted-sort.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Number});
test('submitted sorting toggles chronological order and preserves missing dates last',()=>{
 const dates=['2026-11-02 14:17','','2026-09-30 15:31','invalid','2026-10-30 15:28'];
 const asc=[...dates].sort((a,b)=>exports.compareSubmitted(a,b,'asc'));
 assert.deepEqual(asc,['2026-09-30 15:31','2026-10-30 15:28','2026-11-02 14:17','','invalid']);
 const desc=[...dates].sort((a,b)=>exports.compareSubmitted(a,b,'desc'));
 assert.deepEqual(desc,['2026-11-02 14:17','2026-10-30 15:28','2026-09-30 15:31','','invalid']);
 assert.equal(dates[0],'2026-11-02 14:17');
});
test('Excel date serials and ISO timestamps compare as dates',()=>{
 const serial=String(Date.parse('2026-11-02T14:17:00Z')/86400000+25569);
 assert.equal(exports.compareSubmitted(serial,'2026-11-02 14:17','asc'),0);
 assert.equal(exports.compareSubmitted('2026-11-02T18:17:00+04:00','2026-11-02 14:17','desc'),0);
 assert.equal(exports.compareSubmitted('2026/11/02 14:17','2026-11-02 14:17','asc'),0);
});
