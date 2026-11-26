import {securityAccess} from '../../lib/security-http.ts';
export {UPaySecurityAccount,UPayAccountDirectory} from '../../lib/security-objects.ts';
export default {
 async fetch(request,env){
  if(new URL(request.url).pathname==='/upay-logo.png')return new Response('',{headers:{'Content-Type':'image/png'}});
  const decision=await securityAccess(request,env);
  if(decision.response)return decision.response;
  return Response.json({principal:decision.principal,canExport:decision.canExport,canManageAccounts:decision.canManageAccounts,includeInHouse:decision.includeInHouse,viewApiClients:decision.viewApiClients});
 }
};
