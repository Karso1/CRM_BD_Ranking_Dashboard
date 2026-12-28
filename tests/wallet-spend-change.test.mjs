import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const exports = {};
const source = fs.readFileSync('lib/wallet-profile-batch.ts', 'utf8');
const {outputText} = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}});
vm.runInNewContext(outputText, {exports, Date, crypto, TextDecoder});
const profile = (uid, purchases, bd = '') => [uid, '', bd, '', 'unmapped', null, [], purchases, []];

test('uses equal inclusive windows and classifies by purchases, including zero amounts', () => {
  const rows = [
    profile('A', [['2026-12-17', 1, 90], ['2026-12-18', 1, 20], ['2026-12-31', 1, 0], ['2027-01-01', 1, 80]], 'BD A'),
    profile('B', [['2026-12-24', 1, 35]]),
    profile('C', [['2026-12-25', 1, 10]]),
    profile('D', [['2026-12-17', 1, 90]]),
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(exports.spendingChanges(rows, '2026-12-31', 7))), [
    {uid: 'B', bd: '', agent: '', prior: 35, current: 0, delta: -35, group: 'prior'},
    {uid: 'A', bd: 'BD A', agent: '', prior: 20, current: 0, delta: -20, group: 'both'},
    {uid: 'C', bd: '', agent: '', prior: 0, current: 10, delta: 10, group: 'current'},
  ]);
});

test('validates the profile digest and rejects stale dates', async () => {
  const file = new Blob([JSON.stringify({end: '2026-12-31', rows: []})]);
  const batch = Buffer.from(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())).toString('hex');
  assert.equal((await exports.readProfileBatch(file, '2026-12-31', {batch, count: 0})).end, '2026-12-31');
  await assert.rejects(() => exports.readProfileBatch(file, '2026-12-30', {batch, count: 0}), /metadata/);
  await assert.rejects(() => exports.readProfileBatch(file, '2026-12-31', {batch: 'another', count: 0}), /mismatch/);
});
