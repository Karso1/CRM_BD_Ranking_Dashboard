import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/reporting-period.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Intl,Date,Error});
const p=(id,end)=>({id,start:id+'-01',end,daily:[{date:end}]});
test('current month wins over future target-only month',()=>{
 const november=p('2026-11','2026-11-08');const rows=[p('2026-10','2026-10-31'),november,{...p('2026-12','2026-12-01'),daily:[]}];
 assert.equal(exports.defaultReportingPeriod(rows,'2026-11-09'),november);
 assert.equal(exports.reportingEnd(november,'2026-11-09'),'2026-11-08');
});
test('at month rollover, stay on November until the first December daily report is published',()=>{
 const november=p('2026-11','2026-11-30');
 const decemberTargets={...p('2026-12','2026-12-01'),daily:[]};
 const today='2026-12-01';
 const before=exports.defaultReportingPeriod([decemberTargets,november],today);
 assert.equal(before,november);
 assert.equal(exports.reportingEnd(before,today),'2026-11-30');
 const decemberReport={...decemberTargets,daily:[{date:'2026-12-01',details:[]}]};
 const after=exports.defaultReportingPeriod([november,decemberReport],today);
 assert.equal(after,decemberReport);
 assert.equal(exports.reportingEnd(after,today),'2026-12-01');
});
test('a future daily report cannot move the default month forward',()=>{
 const november=p('2026-11','2026-11-30');
 assert.equal(exports.defaultReportingPeriod([november,p('2026-12','2026-12-02')],'2026-12-01'),november);
});
test('fall back to the latest eligible month when every month only has targets',()=>{
 const november={...p('2026-11','2026-11-01'),daily:[]};
 const december={...p('2026-12','2026-12-01'),daily:[]};
 assert.equal(exports.defaultReportingPeriod([november,december],'2026-12-01'),december);
});
test('when current month is absent, choose latest available past month',()=>assert.equal(exports.defaultReportingPeriod([p('2026-09','2026-09-30'),p('2026-12','2026-12-01')],'2026-11-09').id,'2026-09'));
test('future daily points cannot become the default cutoff',()=>assert.equal(exports.reportingEnd({start:'2026-11-01',end:'2026-12-01',daily:[{date:'2026-11-08'},{date:'2026-12-01'}]},'2026-11-09'),'2026-11-08'));
test('UPW and UPB use their own business date at month boundaries',()=>{
 const now=new Date('2026-10-31T20:00:00Z');assert.equal(exports.reportingDate('wallet',now),'2026-11-01');assert.equal(exports.reportingDate('business',now),'2026-10-31');
});
test('calendar day counts stay correct across DST, leap days, and reversed ranges',()=>{
 const previous=process.env.TZ;
 try {
  for(const zone of ['America/New_York','Europe/London','Asia/Dubai']){
   process.env.TZ=zone;
   assert.equal(exports.reportingDayCount('2026-03-08','2026-03-09'),2,zone);
   assert.equal(exports.reportingDayCount('2026-03-28','2026-03-30'),3,zone);
   assert.equal(exports.reportingDayCount('2026-10-31','2026-11-02'),3,zone);
   assert.equal(exports.reportingDayCount('2024-02-28','2024-03-01'),3,zone);
   assert.equal(exports.reportingDayCount('2026-11-02','2026-11-01'),0,zone);
  }
 } finally { if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous; }
});
test('MTD always retains the full monthly target at earlier cutoffs',()=>{
 for(const end of ['2026-11-01','2026-11-07','2026-11-08'])assert.equal(exports.periodTargetWeight('2026-11','2026-11-01',end,'mtd'),1);
});
test('cross-month targets prorate by calendar month, not the last downloaded date',()=>{
 assert.equal(exports.periodTargetWeight('2026-11','2026-11-01','2026-11-08','range'),8/30);
 assert.equal(exports.periodTargetWeight('2026-10','2026-10-30','2026-11-02','range'),2/31);
 assert.equal(exports.periodTargetWeight('2026-11','2026-10-30','2026-11-02','range'),2/30);
 assert.equal(exports.periodTargetWeight('2024-02','2024-02-01','2024-02-29','range'),1);
 assert.equal(exports.periodTargetWeight('2026-12','2026-11-01','2026-11-08','range'),0);
});

test('all-history defaults to January 2026 without inventing unavailable dates',()=>{
 assert.equal(exports.defaultHistoryStart('2025-04-01','2026-11-10'),'2026-01-01');
 assert.equal(exports.defaultHistoryStart('2026-01-01','2026-11-10'),'2026-01-01');
 assert.equal(exports.defaultHistoryStart('2026-03-01','2026-11-10'),'2026-03-01');
 assert.equal(exports.defaultHistoryStart('2025-04-01','2025-12-31'),'2025-04-01');
});
