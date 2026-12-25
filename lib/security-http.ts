import { isIP } from 'node:net';
import { type AccountBootstrap, type AccountRole, canonicalUsername, type SessionView } from './security-account';
import { csrfToken, digest, equal, passwordHash, randomToken } from './security-crypto';
import { accountsPage, challengePage, enrollmentPage, loginHistoryPage, personalPage, expiredPanel, secureLoginPage, securityMessage, securityPath, temporaryPasswordPage, type AccountDraft, type SecurityLanguage } from './security-pages';
import { isUpayOwner } from './bd-scope';
import { includesPlatform, isPlatformAccess, type PlatformAccess } from './platform-access';
import { privateResponse, trustedSync, type Principal } from './site-access';

export const SECURITY_COOKIE = '__Host-upay_secure';
type Identity = { username: string; token: string };
export type SecurityDecision = { response?: Response; principal: Principal | null; platformAccess?: PlatformAccess; canExport?: boolean; canManageAccounts?: boolean; includeInHouse?: boolean; viewLifecycle?: boolean; viewApiClients?: boolean };

/** Legacy configuration is a migration source, not an alternative password once
 * an account exists in the new strongly consistent account store. */
export function bootstrapAccounts(env: Cloudflare.Env): Map<string, AccountBootstrap> {
  const result = new Map<string, AccountBootstrap>();
  const add = (value: AccountBootstrap) => {
    value.username = canonicalUsername(value.username);
    if (!value.password || value.password.length > 128 || result.has(value.username)) throw new Error('Account configuration unavailable.');
    result.set(value.username, value);
  };
  add({ username: env.DASHBOARD_USERNAME, password: env.DASHBOARD_PASSWORD, role: 'admin', primary: true, owner: '' });
  // Production imports existing credentials once; stored accounts remain authoritative.
  // Staging's approved reset intentionally ignores its obsolete team secrets.
  if (env.SECURITY_ENVIRONMENT === 'production') {
    const parse = (raw: string, keys: string[], limit: number): Record<string,string>[] => {
      const values: unknown = JSON.parse(raw || '[]');
      if (!Array.isArray(values) || values.length > limit || !values.every(value => value && keys.every(key => typeof value[key] === 'string' && value[key].length > 0 && value[key].length <= 128))) throw new Error('Account configuration unavailable.');
      return values;
    };
    for (const value of parse(env.DASHBOARD_ADDITIONAL_ADMINS,['username','password'],20)) add({username:value.username,password:value.password,role:'admin',primary:false,owner:'',includeInHouse:true});
    for (const value of parse(env.DASHBOARD_BD_ACCOUNTS,['username','password','owner'],50)) add({username:value.username,password:value.password,role:'bd',primary:false,owner:value.owner});
  }
  return result;
}
export async function availableBdOwners(env: Cloudflare.Env, access: PlatformAccess = 'both'): Promise<string[]> {
  const names = new Map<string,string>();
  const normalize = (value:string) => value.normalize('NFKC').trim().toLowerCase();
  const platforms = (['business','wallet'] as const).filter(platform => includesPlatform(access, platform));
  const snapshots = await Promise.all(platforms.map(platform=>env.DASHBOARD_SNAPSHOTS.get(`dashboard:${platform}:latest`,{type:'json'})));
  for (const [index,platform] of platforms.entries()) {
    const snapshot = snapshots[index] as Record<string,unknown> | null;
    const data = snapshot?.[platform] as {periods?:{overall?:{name?:unknown}[]}[]} | undefined;
    if (!Array.isArray(data?.periods)) continue;
    for (const period of data.periods) {
      if (!Array.isArray(period.overall)) continue;
      for (const row of period.overall) if (typeof row.name === 'string' && row.name.trim() && !isUpayOwner(row.name)) {
        const name=row.name.trim(); names.set(normalize(name),name);
      }
    }
  }
  return [...names.values()].sort((a,b)=>a.localeCompare(b));
}
export function cookieIdentity(request: Request): Identity | null {
  const matches = (request.headers.get('Cookie')??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(`${SECURITY_COOKIE}=`));
  if(matches.length!==1)return null;
  const value=matches[0].slice(SECURITY_COOKIE.length+1);
  if(!/^v2\.[A-Za-z0-9_-]{1,342}\.[A-Za-z0-9_-]{43}$/.test(value))return null;
  try {
    const [,encoded,token]=value.split('.'),username=Buffer.from(encoded,'base64url').toString('utf8');
    if(canonicalUsername(username)!==username)return null;
    return {username,token};
  }catch{return null;}
}
function cookie(username: string, token: string, expiresAt: number): string {
  const value=`v2.${Buffer.from(username).toString('base64url')}.${token}`;
  return `${SECURITY_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.max(0,Math.floor((expiresAt-Date.now())/1000))}`;
}
function redirect(path: string, setCookie?: string): Response {
  return privateResponse(new Response(null,{status:303,headers:{Location:path,...(setCookie?{'Set-Cookie':setCookie}:{})}}));
}
async function fields(request: Request): Promise<URLSearchParams> {
  if(!(request.headers.get('Content-Type')??'').startsWith('application/x-www-form-urlencoded'))throw new Error('csrf');
  let size=0,text='';const reader=request.body?.getReader(),decoder=new TextDecoder();
  if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new Error('csrf');}text+=decoder.decode(value,{stream:true});}
  return new URLSearchParams(text+decoder.decode());
}
const account = (env: Cloudflare.Env, name: string) => env.SECURITY_ACCOUNTS_V2.getByName(`account:${name}`);
const directory = (env: Cloudflare.Env) => env.SECURITY_DIRECTORY_V2.getByName('directory-v1');
const principalFor = (view: SessionView): Principal => view.role==='admin'?{role:'admin',primary:view.primary}:{role:'bd',owner:view.owner,username:view.username};

async function recoverFromDesktop(request: Request, env: Cloudflare.Env): Promise<Response> {
  const json = (status: number, value: Record<string,unknown>) => privateResponse(Response.json(value,{status}));
  const signature = request.headers.get('UPay-Recovery-Signature');
  if (request.method !== 'POST' || !signature) return json(404,{error:'not-found'});
  try {
    const limitKey = 'primary-desktop-recovery:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown');
    if (!env.LOGIN_RATE_LIMITER || !(await env.LOGIN_RATE_LIMITER.limit({key:limitKey})).success) {
      return json(429,{error:'rate-limited'});
    }
    const username = canonicalUsername(env.DASHBOARD_USERNAME);
    const primary = bootstrapAccounts(env).get(username)!;
    const result = await account(env,username).recoverPrimaryFromDevice(
      request.headers.get('UPay-Recovery-Time') ?? '',
      request.headers.get('UPay-Recovery-Nonce') ?? '',
      signature,
      primary
    );
    return json(200,{username:result.username,temporary:result.temporary});
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'primary-recovery-unauthorized') return json(404,{error:'not-found'});
    if (code === 'primary-recovery-expired') return json(400,{error:'request-expired'});
    if (code === 'primary-recovery-replay') return json(409,{error:'already-used'});
    return json(503,{error:'unavailable'});
  }
}

export async function securityAccess(request: Request, env: Cloudflare.Env): Promise<SecurityDecision> {
  const url=new URL(request.url),path=url.pathname,lang:SecurityLanguage=url.searchParams.get('lang')==='zh'?'zh':'en';
  const panelValue = url.searchParams.get('panel');
  const panel = path.startsWith('/security') && ['light','dark','system'].includes(panelValue ?? '') ? panelValue! : undefined;
  const answer = (response: Response): SecurityDecision => {
    const location = response.headers.get('Location');
    if (panel && location?.startsWith('/security')) {
      const next = new URL(location, url.origin);
      next.searchParams.set('panel', panel);
      response.headers.set('Location', next.pathname + next.search + next.hash);
    }
    return {response,principal:null};
  };
  if(path==='/upay-logo.png'&&['GET','HEAD'].includes(request.method))return {principal:null};
  if(trustedSync(request,env))return {principal:null};
  if(!env.SECURITY_ACCOUNTS_V2||!env.SECURITY_DIRECTORY_V2||!env.DASHBOARD_SESSION_SECRET||!env.DASHBOARD_USERNAME||!env.DASHBOARD_PASSWORD)return answer(privateResponse(new Response('Security service unavailable.',{status:503})));
  if (path === '/recover/device') return answer(await recoverFromDesktop(request,env));
  if (path === '/recover' || path.startsWith('/recover/')) return answer(privateResponse(new Response('Not found',{status:404})));
  let identity:Identity|null=null,view:SessionView|null=null;
  let formData: URLSearchParams | undefined;
  const verifyAction = path === '/security/admin/verify';
  const createAction = path === '/security/admin/create';
  const resetAction = path === '/security/admin/reset-password' ? 'password'
    : path === '/security/admin/reset-mfa' ? 'mfa' : undefined;
  try{
    identity=cookieIdentity(request);
    if(identity)view=await account(env,identity.username).inspect(identity.token);
    const options={lang,view,panel,csrf:identity&&view?csrfToken(identity.token,env.DASHBOARD_SESSION_SECRET):''};
    if(request.method==='POST'&&(path.startsWith('/security/')||path.startsWith('/access/'))){
      if(request.headers.get('Origin')!==url.origin)return answer(privateResponse(new Response('Forbidden',{status:403})));
      if(path==='/access/logout'){
        if(identity&&view)await account(env,identity.username).revoke(identity.token, digest(identity.token));
        return answer(redirect(securityPath('/access',lang),`${SECURITY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`));
      }
      const input=formData=await fields(request),get=(name:string)=>input.get(name)??'';
      const connectingIp = request.headers.get('CF-Connecting-IP') ?? '';
      const ip = isIP(connectingIp) ? connectingIp : undefined;
      if(path==='/access/login'){
        if(!env.LOGIN_RATE_LIMITER||(await env.LOGIN_RATE_LIMITER.limit({key:request.headers.get('CF-Connecting-IP')??'unknown'})).success!==true)return answer(secureLoginPage({...options,message:securityMessage('limited',lang)},429));
        const password=get('password');
        if(password.length>128||!password)return answer(secureLoginPage({...options,message:securityMessage('credentials',lang)},401));
        let username:string;try{username=canonicalUsername(get('username'));}catch{return answer(secureLoginPage({...options,message:securityMessage('credentials',lang)},401));}
        const legacy=bootstrapAccounts(env).get(username);
        if(!legacy&&!(await directory(env).exists(username))){passwordHash(password);return answer(secureLoginPage({...options,message:securityMessage('credentials',lang)},401));}
        const session=await account(env,username).login(password,request.headers.get('User-Agent')??'',legacy,ip);
        return answer(redirect(session.stage==='full'?'/':securityPath(session.stage==='challenge'?'/access':'/security',lang),cookie(username,session.token,session.expiresAt)));
      }
      if(!identity||!view)return answer(panel ? expiredPanel({lang,panel}) : redirect(securityPath('/access',lang)));
      if(!equal(get('csrf'),options.csrf))throw new Error('csrf');
      const own=account(env,identity.username);
      if(path==='/security/verify'){
        const result=await own.verify(identity.token,get('code'),ip);
        return answer(redirect(result.stage==='full'?'/':securityPath('/security',lang),cookie(identity.username,result.token,result.expiresAt)));
      }
      if(path==='/security/mfa/start'){
        const setup=await own.beginMfa(identity.token,get('password'),get('code'));
        return answer(await enrollmentPage(setup.seed,options));
      }
      if(path==='/security/mfa/confirm'){
        const result=await own.confirmMfa(identity.token,get('code'),ip);
        const destination = result.stage === 'change' ? securityPath('/security',lang)
          : panel || view.stage === 'full' ? securityPath('/security',lang) : '/';
        return answer(redirect(destination,cookie(identity.username,result.token,result.expiresAt)));
      }
      if(path==='/security/password'){
        if(get('next')!==get('confirm'))throw new Error('password-confirm');
        const result=await own.changePassword(identity.token,get('password'),get('next'),get('code'),ip);
        const destination = result.stage === 'enroll' ? securityPath('/security',lang)
          : view.stage === 'change' ? '/' : securityPath('/security',lang)+'&saved=1';
        return answer(redirect(destination,cookie(identity.username,result.token,result.expiresAt)));
      }
      if(path==='/security/mfa/disable'){
        const result=await own.disableMfa(identity.token,get('password'),get('code'));
        return answer(redirect(securityPath('/security',lang),cookie(identity.username,result.token,result.expiresAt)));
      }
      if(path==='/security/sessions'){
        if(view.stage!=='full')throw new Error('forbidden');
        await own.revoke(identity.token,get('id'));
        return answer(redirect(securityPath('/security',lang)));
      }
      if(path.startsWith('/security/admin/')){
        if(!view.manageBd||view.stage!=='full'||!view.mfa)throw new Error('forbidden');
        if(path==='/security/admin/verify'){
          await own.elevate(identity.token,get('password'),get('code'));
          const reset = get('reset');
          const next = get('create') === 'yes' ? '&create=1'
            : get('selected') ? `&user=${encodeURIComponent(canonicalUsername(get('selected')))}` : '';
          return answer(redirect(securityPath('/security/accounts',lang)+next+(reset==='password'||reset==='mfa'?'&reset='+reset:'')));
        }
        await own.assertManager(identity.token,path === '/security/admin/create');
        const username=canonicalUsername(get('username')),legacy=bootstrapAccounts(env).get(username),target=account(env,username);
        const scope=get('role');
        const includeInHouse=scope==='admin-full';
        const role=includeInHouse?'admin':scope;
        let owner = get('owner').trim();
        if (role === 'bd' && (path === '/security/admin/create' || path === '/security/admin/update')) {
          if (isUpayOwner(owner)) throw new Error('owner-internal');
          const owners = await availableBdOwners(env,view.platformAccess);
          const key = owner.normalize('NFKC').toLowerCase();
          const selected = owners.find(name=>name.normalize('NFKC').toLowerCase()===key);
          if (!selected) throw new Error('owner');
          owner = selected;
        }
        const delegate = view.primary ? undefined : {username:identity.username,platformAccess:view.platformAccess};
        const requestedAccess = get('platformAccess');
        if (requestedAccess && (!isPlatformAccess(requestedAccess) || delegate)) throw new Error('forbidden');
        const platformAccess = isPlatformAccess(requestedAccess) ? requestedAccess : undefined;
        const reportExport = get('reportExport') === 'yes';
        const viewLifecycle = get('viewLifecycle') === 'yes';
        const viewApiClients = get('viewApiClients') === 'yes';
        const manageBd = get('manageBd') === 'yes';
        if (delegate && (reportExport || manageBd || includeInHouse || viewLifecycle || viewApiClients || (role && role !== 'bd'))) throw new Error('forbidden');
        let event='',temporary='';
        if(path==='/security/admin/create'){
          if(legacy)throw new Error('exists');
          if(await target.summary()){await directory(env).register([username]);throw new Error('exists');}
          if(role!=='admin'&&role!=='bd')throw new Error('forbidden');
          if(role==='bd'&&(!get('owner').trim()||get('owner').length>128))throw new Error('owner');
          // Reserve capacity first. A failed creation can safely retry a reserved
          // name with no account state; it never becomes an unlisted account.
          await directory(env).register([...bootstrapAccounts(env).keys(),username]);
          temporary=randomToken();
          await target.create({username,password:temporary,role,primary:false,owner:role==='bd'?owner:'',platformAccess,reportExport,manageBd,includeInHouse,viewLifecycle,viewApiClients},delegate);
          await directory(env).register([username]);event='account-created';
        }else{
          if(!legacy&&!(await directory(env).exists(username)))throw new Error('forbidden');
          if(path==='/security/admin/update'){
            if(role!=='admin'&&role!=='bd')throw new Error('forbidden');
            await target.adminUpdate({role:role as AccountRole,owner,active:get('active')==='yes',platformAccess,reportExport,manageBd,includeInHouse,viewLifecycle,viewApiClients},legacy,delegate);event='account-updated';
          }else if(path==='/security/admin/reset-password'||path==='/security/admin/reset-mfa'){
            if(get('confirm')!=='yes')throw new Error('confirm-reset');
            const kind=path.endsWith('reset-password')?'password':'mfa';
            if(kind==='mfa'&&get('reason')&&(get('reason').trim().length<5||get('reason').length>300))throw new Error('reset-reason');
            const result=await target.adminReset(kind,legacy,delegate);temporary=result.temporary;event=kind==='password'?'password-reset':'mfa-reset';
          }else return answer(privateResponse(new Response('Not found',{status:404})));
        }
        await directory(env).log({at:Date.now(),actor:identity.username,target:username,event,...(event==='mfa-reset'?{reason:get('reason').trim() || 'Administrator confirmed authenticator reset'}:{} )});
        if(temporary)return answer(temporaryPasswordPage(username,temporary,options));
        return answer(redirect(securityPath('/security/accounts',lang)+`&user=${encodeURIComponent(username)}&saved=${event==='mfa-reset'?'mfa':'permissions'}`));
      }
      return answer(privateResponse(new Response('Not found',{status:404})));
    }
    if(path==='/access'){
      if(!['GET','HEAD'].includes(request.method))return answer(privateResponse(new Response('Method not allowed',{status:405})));
      if(!view)return answer(secureLoginPage(options));
      return answer(view.stage==='challenge'?challengePage(options):redirect(view.stage==='full'?'/':securityPath('/security',lang)));
    }
    if(path==='/security/accounts/logins'){
      if(request.method!=='GET')return answer(privateResponse(new Response('Method not allowed',{status:405})));
      if(!view||!identity)return answer(panel ? expiredPanel({lang,panel}) : redirect(securityPath('/access',lang)));
      if(!view.primary||view.stage!=='full')return answer(privateResponse(new Response('Forbidden',{status:403})));
      const names=[...new Set([...bootstrapAccounts(env).keys(),...await directory(env).list()])].sort();
      const selected=url.searchParams.get('user')??identity.username;
      if(!names.includes(selected))return answer(privateResponse(new Response('Not found',{status:404})));
      const events=await account(env,selected).loginHistory();
      return answer(loginHistoryPage(names,selected,events,options));
    }
    if(path==='/security'||path==='/security/accounts'){
      if(request.method!=='GET')return answer(privateResponse(new Response('Method not allowed',{status:405})));
      if(!view||!identity)return answer(panel ? expiredPanel({lang,panel}) : redirect(securityPath('/access',lang)));
      if(view.stage==='challenge')return answer(challengePage(options));
      if(path==='/security/accounts'){
        if(!view.manageBd||view.stage!=='full')return answer(privateResponse(new Response('Forbidden',{status:403})));
        const legacy=bootstrapAccounts(env),dir=directory(env);
        const selected=url.searchParams.get('user')??'';
        const creating=url.searchParams.get('create')==='1';
        // Editing needs one account, not the entire directory. Listing needs no dashboard data.
        const names=selected ? [canonicalUsername(selected)] : creating ? [] : [...new Set([...legacy.keys(),...await dir.list()])];
        const [profiles,audit,bdOwners]=await Promise.all([
          Promise.all(names.map(name=>account(env,name).summary(legacy.get(name)))),
          view.primary && !selected && !creating ? dir.audit() : Promise.resolve([]),
          selected || creating ? availableBdOwners(env,view.platformAccess) : Promise.resolve([]),
        ]);
        const saved = url.searchParams.get('saved');
        const message = saved === 'mfa'
          ? (lang === 'zh' ? '已重置 2FA。旧会话已退出。' : '2FA reset. Previous sessions were signed out.')
          : saved === 'permissions' ? (lang === 'zh' ? '权限已保存。' : 'Permissions saved.') : undefined;
        return answer(accountsPage(profiles.filter((x):x is NonNullable<typeof x>=>x!==null && (view?.primary || (x.role==='bd' && includesPlatform(view!.platformAccess,x.platformAccess)))),audit,selected,{
          ...options,bdOwners,createAccount:creating,
          reset: url.searchParams.get('reset')==='mfa'?'mfa':url.searchParams.get('reset')==='password'?'password':undefined,
          message,success:Boolean(message)
        }));
      }
      return answer(personalPage({...options,success:url.searchParams.get('saved')==='1',message:url.searchParams.get('saved')==='1'?(lang==='zh'?'密码已更新，其他登录会话已退出。':'Password updated. Other sessions have been signed out.'):undefined}));
    }
    if(path.startsWith('/security/')||path.startsWith('/access/'))return answer(privateResponse(new Response('Not found',{status:404})));
    if(!view||view.stage!=='full'){
      const api=path.startsWith('/api/')||/\.[a-z0-9]+$/i.test(path)||request.headers.has('RSC');
      return answer(api?privateResponse(Response.json({error:view?'Security setup required.':'Authentication required.'},{status:view?403:401})):redirect(securityPath(view?'/security':'/access',lang)));
    }
    const principal=principalFor(view);
    if(path==='/api/dashboard' && view.platformAccess!=='both' && url.searchParams.get('platform')!==view.platformAccess)
      return answer(privateResponse(Response.json({error:'Forbidden.'},{status:403})));
    if(principal.role==='bd'&&!(['GET','HEAD'].includes(request.method)&&(path==='/'||path.startsWith('/_next/')||path==='/vinext-client-entry-manifest.json'||path==='/api/permissions'||((path==='/api/wallet-lifecycle'||path==='/api/wallet-segments')&&view.viewLifecycle&&(view.platformAccess==='wallet'||view.platformAccess==='both'))||(path==='/api/api-clients'&&view.viewApiClients)||(path==='/api/dashboard'&&url.searchParams.get('refresh')!=='1'))))return answer(privateResponse(Response.json({error:'Forbidden.'},{status:403})));
    return {principal,platformAccess:view.platformAccess,canExport:view.reportExport,canManageAccounts:view.manageBd,includeInHouse:view.includeInHouse,viewLifecycle:view.viewLifecycle,viewApiClients:view.viewApiClients};
  }catch(error){
    const code=error instanceof Error?error.message:'unavailable',message=securityMessage(code,lang);
    if(code==='session'&&panel)return answer(expiredPanel({lang,panel}));
    if(code==='session')return answer(redirect(securityPath('/access',lang),`${SECURITY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`));
    const options={lang,view,panel,csrf:identity&&view?csrfToken(identity.token,env.DASHBOARD_SESSION_SECRET):'',message};
    const status=message===securityMessage('unavailable',lang)?503:code==='limited'?429:['forbidden','reauth','csrf','primary-protected','mfa-required'].includes(code)?403:code==='credentials'||code==='code'?401:400;
    if(path==='/access/login')return answer(secureLoginPage(options,status));
    if(view?.stage==='challenge')return answer(challengePage(options,status));
    if(identity&&view&&path==='/security/mfa/confirm'&&['code','limited'].includes(code)){
      try{return answer(await enrollmentPage(await account(env,identity.username).pendingMfa(identity.token),options,status));}catch{/* Expired setup falls back to personal security. */}
    }
    if(view&&identity&&path.startsWith('/security/admin/')&&view.manageBd&&view.stage==='full'){
      try{
        const legacy=bootstrapAccounts(env),names=[...new Set([...legacy.keys(),...await directory(env).list()])];
        const profiles=await Promise.all(names.map(name=>account(env,name).summary(legacy.get(name))));
        const getDraft = (name: string, max: number) => (formData?.get(name) ?? '').slice(0,max);
        const editing = !verifyAction && !createAction;
        const selected = getDraft(verifyAction ? 'selected' : 'username',342);
        const draft: AccountDraft | undefined = createAction || path === '/security/admin/update' ? {
          username:getDraft('username',64), owner:getDraft('owner',128), role:['admin','admin-full'].includes(getDraft('role',10)) ? 'admin':'bd',
          includeInHouse:getDraft('role',10)==='admin-full',
          platformAccess:isPlatformAccess(getDraft('platformAccess',8)) ? getDraft('platformAccess',8) as PlatformAccess : undefined,
          active:getDraft('active',3)==='yes', reportExport:getDraft('reportExport',3)==='yes',
          viewLifecycle:getDraft('viewLifecycle',3)==='yes', manageBd:getDraft('manageBd',3)==='yes', viewApiClients:getDraft('viewApiClients',3)==='yes'
        } : undefined;
        const reason = getDraft('reason',300);
        return answer(accountsPage(profiles.filter((x):x is NonNullable<typeof x>=>x!==null && (view?.primary || (x.role==='bd' && includesPlatform(view!.platformAccess,x.platformAccess)))),
          [], verifyAction || editing ? selected : '', {
            ...options, bdOwners:await availableBdOwners(env,view.platformAccess), view:{...view,elevated:code==='reauth'?false:view.elevated},
            createAccount:createAction || (verifyAction && getDraft('create',3)==='yes'),
            draft, reset:resetAction ?? (verifyAction ? getDraft('reset',8)==='mfa'?'mfa':getDraft('reset',8)==='password'?'password':undefined : undefined), reason
          },status));
      }catch{/* Keep a safe error page if the directory itself is unavailable. */}
    }
    if(view)return answer(personalPage(options,status));
    return answer(secureLoginPage(options,503));
  }
}
