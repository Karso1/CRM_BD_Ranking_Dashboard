import {securityAccess} from '../../lib/security-http.ts';
export {UPaySecurityAccount,UPayAccountDirectory} from '../../lib/security-objects.ts';
export default {
 async fetch(request,env){
  if(new URL(request.url).pathname==='/upay-logo.png')return new Response('',{headers:{'Content-Type':'image/png'}});
  let reads=0;
  const original=env.DASHBOARD_SNAPSHOTS;
  const measured=new Proxy(env,{get(target,key){return key==='DASHBOARD_SNAPSHOTS'?{get(...args){reads++;return original.get(...args);}}:Reflect.get(target,key);}});
  const decision=await securityAccess(request,measured);
  if(decision.response){decision.response.headers.set('X-Test-Dashboard-Reads',String(reads));return decision.response;}
  return Response.json({principal:decision.principal,platformAccess:decision.platformAccess,canExport:decision.canExport,canManageAccounts:decision.canManageAccounts,includeInHouse:decision.includeInHouse,viewLifecycle:decision.viewLifecycle,viewApiClients:decision.viewApiClients});
 }
};
