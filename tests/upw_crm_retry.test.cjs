const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname,'../tools/upw-download/chrome-extension/lifecycle.js'),'utf8');

function simulate(mode) {
  const calls = [];
  const sandbox = vm.createContext({calls,mode});
  return [calls, vm.runInContext(script + `
    class PageNotReadyError extends Error {}
    let cancelled = false;
    const progress = async () => {};
    const sleep = async () => {};
    lifecycleQuery = async source => {
      calls.push(source.label);
      if (source.label==='用户注册') return 1;
      if (mode==='cancel') cancelled=true;
      if (mode==='invalid') throw new Error("数量不符");
      if (mode==='recover' && calls.length===3) return 2;
      throw new PageNotReadyError("timeout");
    };
    (async () => {
      await collectVerifiedSource(LIFECYCLE_SOURCES.registrations,'a','b');
      return collectVerifiedSource(LIFECYCLE_SOURCES.applications,'a','b');
    })();
  `,sandbox)];
}

test('a transient application timeout does not restart registration', async () => {
  const [calls,result]=simulate('recover');
  assert.equal(await result,2);
  assert.deepEqual(calls,['用户注册','开卡申请','开卡申请']);
});
for (const mode of ['cancel','invalid','timeout']) {
  test('stop safely on '+mode, async () => {
    const [calls,result]=simulate(mode);
    await assert.rejects(result,mode==='invalid'?/数量不符/:/timeout/);
    assert.equal(calls.length,mode==='timeout'?4:2);
  });
}
