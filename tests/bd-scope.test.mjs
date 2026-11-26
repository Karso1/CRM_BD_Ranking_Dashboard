import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const {outputFiles:[compiled]} = await build({entryPoints:['lib/bd-scope.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {scopedDashboard,stagingBdDashboard} = await import('data:text/javascript;base64,'+Buffer.from(compiled.text).toString('base64'));

for (const platform of ['business', 'wallet']) {
  test(`${platform} BD snapshot contains Katrina only, including daily rows and profiles`, () => {
    const source = {
      environment: 'staging', updatedAt: '2026-09-29', secretMetadata: 'do not leak',
      [platform]: { hidden: 'other data', profiles: [
        { name: 'K agent', owner: 'Katrina', type: '代理商', email: 'k@example.test' },
        { name: 'Other agent', owner: 'Other', type: '代理商', email: 'other@example.test' },
      ], periods: [{ id: '2026-09', label: 'September', start: '2026-09-01', end: '2026-09-29', hidden: 'not allowed',
        overall: [{ name: 'Katrina', recharge: 3 }, { name: 'Other', recharge: 999 }],
        details: [{ name: 'K agent', owner: 'Katrina', recharge: 3 }, { name: 'Other agent', owner: 'Other', recharge: 999 }],
        daily: [{ date: '2026-09-29', hidden: 'not allowed', details: [
          { name: 'K agent', owner: 'Katrina', recharge: 3 }, { name: 'Other agent', owner: 'Other', recharge: 999 },
        ] }],
      }] },
    };
    const result = scopedDashboard(source, platform, 'katrina');
    const serialized = JSON.stringify(result);
    assert.ok(result); assert.equal(result[platform].periods[0].overall.length, 1);
    assert.equal(result[platform].periods[0].details.length, 1);
    assert.equal(result[platform].periods[0].daily[0].details.length, 1);
    assert.equal(result[platform].profiles.length, 1);
    assert.doesNotMatch(serialized, /Other|999|other@example|hidden|secretMetadata/);
    assert.equal(source[platform].periods[0].details.length, 2);
  });
}

for (const platform of ['business','wallet']) {
  test(`${platform} excludes UPay in-house from the staging BD team scope`, () => {
    const rows = [
      {name:'Katrina agent',owner:'Katrina',recharge:5},
      {name:'Victor agent',owner:'Victor',recharge:7},
      {name:'Private internal agent',owner:' ＵＰａｙ ',recharge:5000,email:'private@example.test'},
      {name:'UPay · Catchall',owner:'Victor',recharge:9000},
    ];
    if (platform === 'wallet') rows.push({name:'Wallet internal fallback',owner:'Unknown internal',recharge:8000});
    const fixture = {environment:'staging',[platform]:{
      profiles:rows,
      periods:[{
        overall:[{name:'Katrina',recharge:5},{name:'Victor',recharge:7},{name:'UPay',recharge:5000}],
        details:rows,
        daily:[{date:'2026-11-25',details:rows}],
        unrelatedTotal:5000,
      }]
    }};
    const team = stagingBdDashboard(fixture,platform);
    const period = team[platform].periods[0];
    assert.equal(period.overall.reduce((sum,row)=>sum+row.recharge,0),12);
    assert.equal(period.details.length,2);
    assert.equal(period.daily[0].details.length,2);
    assert.equal(team[platform].profiles.length,2);
    assert.doesNotMatch(JSON.stringify(team),/private@example|5000|8000|9000|unrelatedTotal|UPay/);
    assert.equal(stagingBdDashboard(fixture,platform,'UPay')[platform].periods[0].details.length,0);
    assert.equal(stagingBdDashboard(fixture,platform,'Victor')[platform].periods[0].details.length,1);
    assert.equal(fixture[platform].periods[0].overall.length,3);
  });
}

test('staging Worker restricts the dashboard route for BD supervisors', async () => {
  const {outputFiles:[worker]} = await build({
    entryPoints:['worker.ts'],bundle:true,write:false,platform:'node',format:'esm',
    define:{'process.env.NEXT_PUBLIC_DEPLOYMENT_ENV':'"staging"'},
    plugins:[{
      name:'stub-worker-boundaries',
      setup(build) {
        build.onResolve({filter:/^(vinext\/server\/fetch-handler|\.\/lib\/security-http|\.\/lib\/security-objects)$/},
          args=>({path:args.path,namespace:'test-stub'}));
        build.onLoad({filter:/.*/,namespace:'test-stub'},args=>{
          if (args.path.endsWith('security-http')) return {contents:
            'export async function securityAccess(request){ return {principal:request.headers.has("Test-BD")?{role:"bd",owner:"Victor",username:"victor"}:{role:"admin",primary:request.headers.has("Test-Primary")},includeInHouse:request.headers.has("Test-Full-Scope"),viewApiClients:request.headers.has("Test-CRM")}; }'};
          if (args.path.endsWith('security-objects')) return {contents:
            'export class UPaySecurityAccount {} export class UPayAccountDirectory {}'};
          return {contents:'export default {fetch: async () => Response.json({unrestricted:true})};'};
        });
      },
    }],
  });
  const {default: stagingWorker}=await import('data:text/javascript;base64,'+Buffer.from(worker.text).toString('base64'));
  const env={
    DASHBOARD_USERNAME:'upay',
    DASHBOARD_SNAPSHOTS:{get:async key=>key==='crm:api-clients:v1'?{
      records:[{'Responsible BD':' Victor ','Legal Entity Name':'Victor Client'},{'Responsible BD':'Katrina','Legal Entity Name':'Katrina Client'},
        {'Responsible BD':'UPay','Legal Entity Name':'UPay Internal'},{'Legal Entity Name':'Unassigned'}],
      updatedAt:'2026-11-26',source:'internal.xlsx',
    }:{environment:'staging',business:{periods:[{overall:[{name:'Victor'},{name:'UPay'}]}]}}},
    ASSETS:{fetch:async()=>new Response(null,{status:404})},
  };
  const path='https://staging.example.test/api/dashboard?platform=business';
  const scoped=await stagingWorker.fetch(new Request(path),env,{});
  assert.equal(scoped.status,200);
  assert.deepEqual((await scoped.json()).business.periods[0].overall,[{name:'Victor'}]);
  assert.equal((await stagingWorker.fetch(new Request(path+'&refresh=1'),env,{})).status,403);
  assert.equal((await stagingWorker.fetch(new Request(path,{method:'POST'}),env,{})).status,403);
  const full=await stagingWorker.fetch(new Request(path,{headers:{'Test-Full-Scope':'yes'}}),env,{});
  assert.deepEqual(await full.json(),{unrestricted:true});
  const noRefresh=await stagingWorker.fetch(new Request(path+'&refresh=1',{headers:{'Test-Full-Scope':'yes'}}),env,{});
  assert.equal(noRefresh.status,403);
  const primary=await stagingWorker.fetch(new Request(path,{headers:{'Test-Primary':'yes'}}),env,{});
  assert.deepEqual(await primary.json(),{unrestricted:true});
  const crm='https://staging.example.test/api/api-clients';
  const permission='https://staging.example.test/api/permissions';
  const bdHeaders={'Test-BD':'yes','Test-CRM':'yes'};
  assert.equal((await stagingWorker.fetch(new Request(crm,{headers:{'Test-BD':'yes'}}),env,{})).status,403);
  const bdClients=await stagingWorker.fetch(new Request(crm,{headers:bdHeaders}),env,{});
  assert.deepEqual((await bdClients.json()).records.map(row=>row['Legal Entity Name']),['Victor Client']);
  const bdPermissions=await stagingWorker.fetch(new Request(permission,{headers:bdHeaders}),env,{});
  assert.equal((await bdPermissions.json()).canImportApiClients,false);
  assert.equal((await stagingWorker.fetch(new Request(crm,{method:'POST',headers:bdHeaders}),env,{})).status,403);
  const team=await stagingWorker.fetch(new Request(crm,{headers:{'Test-CRM':'yes'}}),env,{});
  assert.deepEqual((await team.json()).records.map(row=>row['Legal Entity Name']),['Victor Client','Katrina Client']);
  const fullClients=await stagingWorker.fetch(new Request(crm,{headers:{'Test-CRM':'yes','Test-Full-Scope':'yes'}}),env,{});
  assert.equal((await fullClients.json()).records.length,4);
  const rootPermissions=await stagingWorker.fetch(new Request(permission,{headers:{'Test-Primary':'yes'}}),env,{});
  assert.equal((await rootPermissions.json()).canImportApiClients,true);
});
