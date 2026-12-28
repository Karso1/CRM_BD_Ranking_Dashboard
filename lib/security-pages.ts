import QRCode from 'qrcode';
import { randomToken, totp } from './security-crypto';
import { LOGIN_HISTORY_LIMIT, type AccountView, type Audit, type LoginEvent, type SessionView } from './security-account';
import { loginPage, privateResponse } from './site-access';
import type { PlatformAccess } from './platform-access';

export type SecurityLanguage = 'en' | 'zh';
export const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, x => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[x]!);
export type AccountDraft = {
  username: string; owner: string; role: 'bd' | 'admin'; active: boolean;
  platformAccess?: PlatformAccess;
  reportExport: boolean; manageBd: boolean; includeInHouse: boolean; viewLifecycle: boolean; viewApiClients: boolean;
};
type PageOptions = { bdOwners?: string[]; bdPicker?: boolean; copyTemporaryPassword?: boolean; reason?: string; createAccount?: boolean; draft?: AccountDraft; reset?: 'password' | 'mfa'; success?: boolean; lang: SecurityLanguage; view?: SessionView | null; csrf?: string; message?: string; cookie?: string; languagePath?: string; panel?: string };
function pagePath(path: string, options: PageOptions) {
  return securityPath(path, options.lang) + (options.panel ? '&panel=' + options.panel : '');
}
const words = (lang: SecurityLanguage) => (en: string, zh: string) => lang === 'zh' ? zh : en;
export const securityPath = (path: string, lang: SecurityLanguage) => `${path}?lang=${lang}`;
const errors: Record<string, [string,string]> = {
  credentials:['The password is incorrect, the account is unavailable, or the temporary password has expired.','密码不正确、账号不可用或临时密码已过期。'],
  code:['The code is invalid or already used. Enter a new authenticator code.','验证码无效或已使用，请输入新的动态码。'],
  limited:['Too many failed attempts. Wait 15 minutes and try again.','失败次数较多，请等待 15 分钟后重试。'],
  enrollment:['The setup has expired. Start authenticator setup again.','绑定已过期，请重新开始验证器绑定。'],
  'password-length':['Use a password between 6 and 128 characters.','新密码需要 6–128 个字符。'],
  'password-same':['Choose a different password.','新密码需要与原密码不同。'],
  'password-confirm':['The new passwords do not match.','两次输入的新密码不一致。'],
  username:['Use a username of 1–64 letters, numbers or . _ @ + -.','用户名为 1–64 位字母、数字或 . _ @ + -。'],
  exists:['This username already exists.','该用户名已存在。'],
  owner:['Select an existing BD from the list.','请从下拉列表选择已有 BD，名称不存在时无法保存。'],
  'owner-internal':['UPay is an in-house owner. Enter a BD name.','UPay 属于自营，请填写 BD 名称。'],
  'confirm-reset':['Confirm the reset before continuing.','请勾选确认后再重置。'],
  'reset-reason':['Enter a reason of 5 to 300 characters.','请填写重置原因，至少 5 个字符。'],
  reauth:['Verify your password and authenticator again before managing accounts.','请先重新验证密码和验证器，再管理账号。'],
  'primary-protected':['The primary account cannot be disabled, demoted or reset here. Use Personal security.','主账号不能在此停用、降权或重置；请使用“个人安全”。'],
  'mfa-required':['Administrators must keep two-factor authentication enabled.','管理员必须保持双重验证开启。'],
  'account-limit':['The account limit has been reached.','账号数量已达到上限。'],
  forbidden:['You do not have permission for this action.','你没有执行此操作的权限。'],
  csrf:['The form has expired. Reload this page and try again.','表单已过期，请刷新页面后重试。'],
  unavailable:['The operation could not be confirmed. Refresh to check the current status before retrying.','暂时无法确认操作结果，请刷新核对当前状态后再重试。'],
};
export function securityMessage(code: string, lang: SecurityLanguage): string {
  const pair = errors[code] ?? errors.unavailable; return pair[lang === 'zh' ? 1 : 0];
}
function hidden(csrf: string, lang: SecurityLanguage) { return `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}"><input type="hidden" name="lang" value="${lang}">`; }
function button(text: string, danger = false) { return `<button class="button${danger?' danger':''}" type="submit">${escapeHtml(text)}</button>`; }
function form(action: string, contents: string, options: PageOptions, extra = '') {
  return `<form method="post" action="${pagePath(action,options)}">${hidden(options.csrf ?? '',options.lang)}${extra}${contents}</form>`;
}
function credentials(options: PageOptions) {
  const t = words(options.lang), hasMfa = options.view?.needsCode;
  return `<label>${t('Current password','当前密码')}<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>${hasMfa?`<label>${t('Authenticator code','验证器动态码')}<input name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label><small>${t('If you just used a code, wait for the next one.','刚用过动态码时，请等下一组。')}</small>`:''}`;
}
function layout(title: string, body: string, options: PageOptions, status = 200): Response {
  const t = words(options.lang), full = options.view?.stage === 'full', nonce = randomToken();
  const copyScript = options.copyTemporaryPassword ? `<script nonce="${nonce}">
  const copyButton = document.querySelector('[data-copy-password]');
  const displayedPassword = document.querySelector('[data-temporary-password]');
  const copyStatus = document.querySelector('[data-copy-status]');
  if (navigator.clipboard && copyButton && displayedPassword && copyStatus) {
    copyButton.hidden = false;
    copyButton.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(displayedPassword.textContent);
        copyStatus.textContent = copyButton.dataset.copied;
      } catch {
        copyStatus.textContent = copyButton.dataset.copyFailed;
      }
    });
  }
  </script>` : '';
  const bdScript = options.bdPicker ? `<script nonce="${nonce}">
  for (const picker of document.querySelectorAll('[data-bd-picker]')) {
    const input=picker.querySelector('input'), open=picker.querySelector('[data-bd-open]'), list=picker.querySelector('[role=listbox]');
    const choices=[...list.querySelectorAll('[data-bd-value]')]; let active=-1;
    const visible=()=>choices.filter(x=>!x.hidden);
    const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;};
    const show=(all=false)=>{const q=all?'':input.value.normalize('NFKC').toLowerCase().trim();choices.forEach(x=>{x.hidden=!x.dataset.bdValue.normalize('NFKC').toLowerCase().includes(q);x.setAttribute('aria-selected',String(x.dataset.bdValue===input.value));});list.querySelector('[data-bd-empty]').hidden=visible().length>0;list.hidden=false;input.setAttribute('aria-expanded','true');active=-1;};
    const select=choice=>{input.value=choice.dataset.bdValue;input.setCustomValidity('');close();input.focus();};
    open.addEventListener('click',()=>{if(list.hidden){input.focus();show(true);}else close();});
    input.addEventListener('input',()=>{input.setCustomValidity('');show();});
    input.addEventListener('keydown',event=>{
      if(event.key==='Escape'){close();return;}
      if(event.key==='Tab'){close();return;}
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(list.hidden)show(true);const items=visible();if(!items.length)return;active=(active+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;choices.forEach(x=>x.classList.remove('focused'));items[active].classList.add('focused');input.setAttribute('aria-activedescendant',items[active].id);items[active].scrollIntoView({block:'nearest'});}
      if(event.key==='Enter'&&!list.hidden){event.preventDefault();const items=visible();if(items[active]||items.length===1)select(items[active]||items[0]);}
    });
    choices.forEach(choice=>choice.addEventListener('click',()=>select(choice)));
    document.addEventListener('click',event=>{if(!picker.contains(event.target))close();});
  }
  </script>` : '';
  const css = `:root{color-scheme:dark;--bg:#071214;--panel:#0b191c;--line:#29423f;--text:#edf7f4;--muted:#91aaa6;--mint:#58d2a5;--input:#091719;--danger:#ff9aa3}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.6 Inter,Arial,'PingFang SC',sans-serif}a{color:var(--mint)}header{border-bottom:1px solid var(--line);padding:20px max(24px,calc((100vw - 1160px)/2));display:flex;align-items:center;justify-content:space-between;gap:20px}.brand{display:flex;align-items:center;gap:10px;font-size:25px;font-weight:700;text-decoration:none}.brand img{width:32px;height:32px}nav{display:flex;gap:16px;flex-wrap:wrap;align-items:center}main{max-width:1160px;margin:auto;padding:28px 24px 64px}h1{font-size:28px;line-height:1.3;margin:8px 0 24px}h2{font-size:18px;margin:0 0 15px}h3{font-size:15px;margin:0 0 12px}.badge{display:inline-block;background:#76541222;border:1px solid #a67d32;color:#d8ad5d;border-radius:20px;padding:1px 9px;font-size:10px;margin-left:8px;vertical-align:middle}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px}.panel{border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:22px;margin-bottom:20px}.panel p{margin:8px 0 16px}p,small{color:var(--muted)}label{display:grid;gap:6px;margin:12px 0}input,select{width:100%;min-height:42px;border:1px solid var(--line);border-radius:6px;padding:9px 12px;background:var(--input);color:var(--text);font:inherit}input[type=checkbox]{width:18px;min-height:18px}label.check{display:flex;align-items:center;gap:9px}input:focus-visible,select:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid var(--mint);outline-offset:3px}.button{display:inline-flex;align-items:center;justify-content:center;min-height:41px;padding:9px 16px;margin-top:13px;border:1px solid transparent;border-radius:6px;background:var(--mint);color:#06251d;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}.button.danger{background:transparent;color:var(--danger);border-color:var(--danger)}.message{padding:14px 18px;border:1px solid #a17742;background:#a1774210;border-radius:8px;margin:16px 0 22px}.success{border-color:var(--mint)}.muted{color:var(--muted)}code,pre{font-family:ui-monospace,SFMono-Regular,monospace;overflow-wrap:anywhere}pre{white-space:pre-wrap;padding:16px;background:var(--input);border:1px solid var(--line);border-radius:7px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px;border-bottom:1px solid var(--line);font-size:12px;vertical-align:top}th{color:var(--muted)}.scroll{overflow-x:auto}.qr{background:white;padding:12px;border-radius:8px;display:inline-block}.qr svg{display:block;width:220px;height:220px}.secret{user-select:all;font-size:17px;letter-spacing:.06em}dl{display:grid;grid-template-columns:max-content 1fr;gap:8px 24px}dt{color:var(--muted)}dd{margin:0}.event{padding:9px 0;border-bottom:1px solid var(--line)}.row{display:flex;justify-content:space-between;gap:14px;align-items:center}.row form{flex:0 0 auto}small{display:block}.narrow{max-width:520px;margin:30px auto}.inline{display:inline}.actions{display:flex;gap:12px;flex-wrap:wrap}.state{font-weight:700;color:var(--mint)}.state.off{color:var(--danger)}@media(prefers-color-scheme:light){:root{color-scheme:light;--bg:#f3f7f8;--panel:#fff;--line:#ccdde0;--text:#18373e;--muted:#5d757d;--mint:#087f61;--input:#fff;--danger:#b33349}.button{color:#fff}}@media(max-width:640px){header{padding:16px;align-items:flex-start}.brand{font-size:21px}main{padding:20px 14px}.grid{grid-template-columns:1fr}.panel{padding:18px}.row{align-items:flex-start;flex-direction:column}dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:12px}}`;
  const html = `<!doctype html><html lang="${options.lang==='zh'?'zh-CN':'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)} · UPay CLM</title><link rel="icon" href="/upay-logo.png"><style nonce="${nonce}">${css}
[data-temporary-password] { user-select:all; }
button[hidden] { display:none; }
.secondary-button { background:transparent; color:var(--mint); border-color:var(--line); }
.form-panel { max-width: 760px; }
.form-panel h2 { margin: 0; }
.form-panel .row { margin-bottom: 16px; }
.form-panel fieldset { border: 1px solid var(--line); border-radius: 8px; margin: 16px 0; padding: 4px 14px; }
.form-panel legend { padding: 0 6px; }
.form-panel form:has(select[name="role"] option:not([value="bd"]):checked) .bd-field,
.form-panel form:has(select[name="role"] option[value="bd"]:checked) .manager-field { display: none; }
.form-panel details { border-top: 1px solid var(--line); padding: 14px 0; }
.form-panel details summary { cursor:pointer; font-weight:600; }
.form-panel details form { margin-top: 12px; }
.account-actions a { white-space:nowrap; }
.account-actions .button { margin-top:0; }
.login-filter { display:flex; flex-wrap:wrap; align-items:end; gap:12px; margin-bottom:16px; }
.login-filter label { width:min(100%, 320px); margin:0; }
.login-filter .button { margin:0; }
body.embedded { background: transparent; }
.embedded > header, .embedded > main > h1 { display:none; }
.embedded > main { max-width:none; padding:0; display:flow-root; }
body.embedded[data-panel="dark"] { color-scheme:dark; --panel:#0b191c; --line:#29423f; --text:#edf7f4; --muted:#91aaa6; --mint:#58d2a5; --input:#091719; --danger:#ff9aa3; }
body.embedded[data-panel="dark"] .button:not(.danger):not(.secondary-button) { color:#06251d; }
body.embedded[data-panel="light"] { color-scheme:light; --panel:#fff; --line:#ccdde0; --text:#18373e; --muted:#5d757d; --mint:#087f61; --input:#fff; --danger:#b33349; }
body.embedded[data-panel="light"] .button:not(.danger):not(.secondary-button) { color:white; }
.bd-picker{position:relative;display:block}.bd-input{display:flex;position:relative}.bd-input input{padding-right:42px}.bd-input>button{position:absolute;right:1px;top:1px;bottom:1px;width:40px;border:0;background:transparent;color:var(--text);cursor:pointer;font-size:20px}.bd-picker [role=listbox]{display:block;max-height:240px;overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--panel);margin-top:4px}.bd-picker [hidden]{display:none!important}.bd-picker [role=option]{display:block;width:100%;padding:9px 12px;border:0;background:transparent;color:var(--text);text-align:left;font:inherit;cursor:pointer}.bd-picker [role=option]:hover,.bd-picker [role=option].focused{background:var(--line)}[data-bd-empty]{display:block;padding:9px 12px;color:var(--muted)}
</style></head><body${options.panel ? ` class="embedded" data-panel="${options.panel}"` : ''}><header><a class="brand" href="${full?'/':pagePath('/security',options)}"><img src="/upay-logo.png" alt="UPay">UPay CLM</a><nav>${full?`<a href="/">${t('Dashboard','返回看板')}</a><a href="${pagePath('/security',options)}">${t('Personal security','个人安全')}</a>${options.view?.manageBd?`<a href="${pagePath('/security/accounts',options)}">${t('Account management','账号管理')}</a>`:''}`:''}<a href="${securityPath(options.languagePath??(options.view?'/security':'/access'),options.lang==='zh'?'en':'zh')}">${options.lang==='zh'?'EN':'中文'}</a>${options.view?form('/access/logout',button(t('Sign out','退出登录')),options):''}</nav></header><main><h1>${escapeHtml(title)}</h1>${options.message?`<div class="message${options.success?' success':''}" role="${options.success?'status':'alert'}">${escapeHtml(options.message)}</div>`:''}${body}</main>${copyScript}${bdScript}</body></html>`;
  const response = privateResponse(new Response(html,{status,headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; img-src 'self' data:; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors ${options.panel ? "'self'" : "'none'"}; base-uri 'none'${options.copyTemporaryPassword || options.bdPicker ? `; script-src 'nonce-${nonce}'` : ''}`,'Referrer-Policy':'no-referrer'}}));
  if (options.panel) response.headers.set('X-Frame-Options','SAMEORIGIN');
  if(options.cookie)response.headers.set('Set-Cookie',options.cookie);
  return response;
}
const date = (value: number, lang: SecurityLanguage) => value ? new Intl.DateTimeFormat(lang==='zh'?'zh-CN':'en-GB',{timeZone:'Asia/Dubai',dateStyle:'medium',timeStyle:'short'}).format(value) : '—';

export function secureLoginPage(options: PageOptions, status = 200): Response {
  if (!options.message) return loginPage(options.lang, '', status, true);
  if (status === 429) return loginPage(options.lang, 'stagingLimited', status, true);
  if (status === 401) return loginPage(options.lang, 'invalid', status, true);
  return loginPage(options.lang, 'unavailable', status, true);
}
export function challengePage(options: PageOptions, status = 200): Response {
  const t=words(options.lang);
  return layout(t('Two-factor verification','双重验证'),`<section class="panel narrow"><p>${t('Enter the six-digit code from your authenticator.','输入验证器中的六位动态码。')}</p>${form('/security/verify',`<label>${t('Authenticator code','验证器动态码')}<input name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" required maxlength="6" autofocus></label>${button(t('Verify and continue','验证并继续'))}`,options)}</section>`,options,status);
}
export function personalPage(options: PageOptions, status = 200): Response {
  const view=options.view!,t=words(options.lang);
  const change=`<section class="panel"><h2>${t('Change password','修改密码')}</h2>${form('/security/password',`${credentials(options)}<label>${t('New password','新密码')}<input name="next" type="password" autocomplete="new-password" required minlength="6" maxlength="128"></label><label>${t('Confirm new password','确认新密码')}<input name="confirm" type="password" autocomplete="new-password" required minlength="6" maxlength="128"></label><small>${t('6–128 characters. Changing it signs out your other sessions.','6–128 个字符。修改后其他登录会话立即失效。')}</small>${button(t('Save password','保存新密码'))}`,options)}</section>`;
  if(view.stage==='change')return layout(t('Set a new password','设置新密码'),`<p>${t('Set your new password to continue to the dashboard.','设置新密码后进入看板。')}</p><div class="narrow">${change}</div>`,options,status);
  const setup=`<section class="panel"><h2>${view.mfa?t('Replace authenticator','更换验证器'):t('Set up two-factor authentication','绑定双重验证')}</h2><p>${t('Scan with Google Authenticator, then enter the six-digit code.','用 Google Authenticator 扫码，输入动态码完成绑定。')}</p>${view.mfa?`<p>${t('Your current authenticator remains active until the replacement is confirmed.','新验证器确认前，原验证器保持有效。')}</p>`:''}${form('/security/mfa/start',`${view.stage==='full'?credentials(options):''}${button(view.mfa?t('Start replacement','开始更换'):t('Start setup','开始绑定'))}`,options)}</section>`;
  if(view.stage==='enroll')return layout(t('Secure your administrator account','完成管理员安全设置'),`<p>${t('Administrators must bind an authenticator before accessing business data.','管理员需先绑定验证器才能进入看板。')}</p><div class="narrow">${setup}</div>`,options,status);
  const sessionLabel = (agent: string) => {
    const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox'
      : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : t('Browser','浏览器');
    const platform = /iPhone|iPad/.test(agent) ? 'iOS' : /Android/.test(agent) ? 'Android'
      : /Windows/.test(agent) ? 'Windows' : /Macintosh/.test(agent) ? 'macOS' : '';
    return platform ? browser + ' · ' + platform : browser;
  };
  const devices=view.sessions.map(s=>`<div class="row event"><div><strong>${escapeHtml(sessionLabel(s.agent))}</strong><small>${date(s.createdAt,options.lang)} · ${s.current?t('This session','当前会话'):t('Other session','其他会话')}</small></div>${s.current?'':form('/security/sessions',`<input type="hidden" name="id" value="${escapeHtml(s.id)}">${button(t('Sign out','退出'))}`,options)}</div>`).join('');
  const disable=view.mfa&&!view.requireMfa?`<section class="panel"><h2>${t('Turn off two-factor authentication','关闭双重验证')}</h2>${form('/security/mfa/disable',`${credentials(options)}${button(t('Turn off 2FA','关闭双重验证'),true)}`,options)}</section>`:'';
  const events=view.audit.slice(0,12).map(e=>`<div class="event"><strong>${escapeHtml(eventLabel(e.event,options.lang))}</strong><small>${date(e.at,options.lang)}</small></div>`).join('');
  return layout(t('Personal security','个人安全'),`<section class="panel"><dl><dt>${t('Account','账号')}</dt><dd>${escapeHtml(view.username)}</dd><dt>${t('Role','角色')}</dt><dd>${view.primary?t('Primary administrator','主账号管理员'):view.role==='admin'?t('Administrator','管理员'):t('BD account','BD 账号')}</dd>${view.role==='bd'?`<dt>${t('BD data scope','BD 数据范围')}</dt><dd>${escapeHtml(view.owner)}</dd>`:''}<dt>${t('Two-factor authentication','双重验证')}</dt><dd class="state">${view.mfa?t('Enabled','已开启'):t('Not configured','未绑定')}${view.requireMfa?` · ${t('Required for administrators','管理员必须开启')}`:''}</dd></dl></section><div class="grid">${change}${setup}${disable}</div><section class="panel"><h2>${t('Signed-in sessions','登录会话')}</h2>${devices}${form('/security/sessions',`<input type="hidden" name="id" value="others">${button(t('Sign out all other sessions','退出其他所有会话'))}`,options)}</section><details class="panel"><summary>${t('Recent security activity','近期安全记录')}</summary>${events||'—'}</details>`,options,status);
}
export async function enrollmentPage(seed: string, options: PageOptions, status = 200): Promise<Response> {
  const t=words(options.lang),uri=totp(seed,options.view!.username).toString();
  const svg=await QRCode.toString(uri,{type:'svg',errorCorrectionLevel:'M',margin:1});
  return layout(t('Confirm your authenticator','确认验证器绑定'),`<section class="panel narrow"><p>${t('Scan the code, then enter the six-digit number. The QR code expires in 10 minutes.','用验证器扫码，再输入六位动态码。二维码 10 分钟内有效。')}</p><div class="qr">${svg}</div><details><summary>${t('Enter the setup key manually','手动输入密钥')}</summary><code class="secret" data-setup-key>${escapeHtml(seed)}</code></details>${form('/security/mfa/confirm',`<label>${t('Six-digit authenticator code','验证器的六位动态码')}<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required maxlength="6"></label>${button(t('Confirm setup','确认绑定'))}`,options)}<p><a href="${pagePath('/security',options)}">${t('Back to security','返回个人安全')}</a></p></section>`,options,status);
}
export function expiredPanel(options: PageOptions): Response {
  const t = words(options.lang);
  return layout(t('Session expired','会话已过期'), `<a class="button" href="${securityPath('/access',options.lang)}" target="_top">${t('Sign in again','重新登录')}</a>`, options, 401);
}
const eventNames:Record<string,[string,string]>={ 'account-migrated':['Account migrated','账号迁移'],'password-accepted':['Password verified','密码验证通过'],'mfa-login':['Two-factor sign-in','双重验证登录'],'mfa-enabled':['Authenticator confirmed','验证器绑定完成'],'mfa-enrollment-started':['Authenticator setup started','开始绑定验证器'],'password-changed':['Password changed','修改密码'],'other-sessions-revoked':['Other sessions signed out','退出其他登录会话'],'session-revoked':['Session signed out','退出登录会话'],'recovery-used':['Recovery code used','使用恢复码'],'recovery-regenerated':['Recovery codes regenerated','重新生成恢复码'],'mfa-disabled':['2FA disabled','关闭双重验证'],'account-created':['Account created','创建账号'],'account-updated':['Account permissions/status changed','修改账号权限或状态'],'password-reset':['Temporary password issued','签发临时密码'],'mfa-reset':['Authenticator reset','重置验证器'],'primary-device-recovery':['Primary account recovered from desktop','从桌面恢复主账号'],'admin-verified':['Administrator verified','管理员身份复核']};
function eventLabel(event:string,lang:SecurityLanguage){return eventNames[event]?.[lang==='zh'?1:0]??event;}
export function loginHistoryPage(names: string[], selected: string, events: LoginEvent[], options: PageOptions): Response {
  const path = '/security/accounts/logins';
  const t = words(options.lang);
  const title = t('Login details', '登录详情');
  const choices = names.map(name => `<option value="${escapeHtml(name)}"${name === selected ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('');
  const formatter = new Intl.DateTimeFormat(options.lang === 'zh' ? 'zh-CN' : 'en-GB', {
    timeZone: 'Asia/Dubai', dateStyle: 'medium', timeStyle: 'medium',
  });
  const rows = events.map(event => `<tr><td>${formatter.format(event.at)}</td><td class="state${event.outcome === 'failure' ? ' off' : ''}">${event.outcome === 'success' ? t('Success', '成功') : t('Failed', '失败')}</td><td>${escapeHtml(event.ip ?? '—')}</td></tr>`).join('');
  return layout(title, `<section class="panel">
    <div class="row"><h2>${title}</h2><a href="${pagePath('/security/accounts', options)}">${t('Back to accounts', '返回账号管理')}</a></div>
    <form method="get" action="${path}" class="login-filter">
      <input type="hidden" name="lang" value="${options.lang}">
      ${options.panel ? `<input type="hidden" name="panel" value="${options.panel}">` : ''}
      <label>${t('Account', '账号')}<select name="user">${choices}</select></label>
      ${button(t('View history', '查看记录'))}
    </form>
    <div class="scroll"><table><thead><tr><th scope="col">${t('Time (Dubai)', '时间（迪拜）')}</th><th scope="col">${t('Result', '结果')}</th><th scope="col">${t('IP address', 'IP 地址')}</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="3">${t('No login events recorded yet.', '暂无登录记录。')}</td></tr>`}</tbody></table></div>
    <p><small>${t(`Up to ${LOGIN_HISTORY_LIMIT} recent events per account, recorded after this feature was enabled.`, `每个账号保留最近 ${LOGIN_HISTORY_LIMIT} 条记录，从功能上线后开始记录。`)}</small></p>
  </section>`, {...options, languagePath:path});
}

export function accountsPage(accounts: AccountView[], audit: Audit[], selected: string, options: PageOptions, status = 200): Response {
  options={...options,languagePath:'/security/accounts'};
  const t=words(options.lang),chosen=accounts.find(a=>a.username===selected),base=pagePath('/security/accounts',options);

  const owners=options.bdOwners ?? [];
  const primary = options.view!.primary;
  const accountRole = (role = 'bd', includeInHouse = false) => primary
    ? `<label>${t('Dashboard data access','可查看的数据')}<select name="role">
      <option value="bd" ${role==='bd'?'selected':''}>${t('Assigned BD only (BD)','仅限绑定的 BD（BD）')}</option>
      <option value="admin" ${role==='admin'&&!includeInHouse?'selected':''}>${t('All BDs, excluding UPay in-house (Administrator)','全部 BD（不含 UPay 自营）')}</option>
      <option value="admin-full" ${role==='admin'&&includeInHouse?'selected':''}>${t('All data, including UPay in-house','全部数据（含 UPay 自营）')}</option>
      </select></label>`
    : '<input type="hidden" name="role" value="bd">';
  const platformLabels = { both:t('Both platforms','两个平台'), business:'UP Business', wallet:'UPay Wallet' };
  const platformField = (access: PlatformAccess) => primary ? `<label>${t('Dashboard platforms','可查看的平台')}
    <select name="platformAccess">${(['wallet','business','both'] as const).map(platform =>
      `<option value="${platform}"${platform===access?' selected':''}>${platformLabels[platform]}</option>`).join('')}</select></label>` : '';
  const permissionFields = (account?: Pick<AccountDraft, 'reportExport' | 'manageBd' | 'viewLifecycle' | 'viewApiClients'>) => primary ? `<fieldset>
    <legend>${t('Additional permissions','附加权限')}</legend>
    <label class="check"><input type="checkbox" name="reportExport" value="yes" ${account?.reportExport?'checked':''}>${t('Export reports','允许导出报表')}</label>
    <label class="check"><input type="checkbox" name="viewApiClients" value="yes" ${account?.viewApiClients?'checked':''}>${t('View API client update','查看 API 客户更新')}</label>
    <label class="check"><input type="checkbox" name="viewLifecycle" value="yes" ${account?.viewLifecycle?'checked':''}>${t('View user lifecycle (all UPW users)','查看用户生命周期（全部 UPW 用户）')}</label>
    <label class="check manager-field"><input type="checkbox" name="manageBd" value="yes" ${account?.manageBd?'checked':''}>${t('Manage BD accounts','允许管理 BD 账号')}</label>
  </fieldset>` : '';
  const scope = (owner = '') => `<label class="bd-field">${t('Assigned BD','绑定 BD')}
    <span class="bd-picker" data-bd-picker>
    <span class="bd-input"><input name="owner" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="bd-choices" autocomplete="off" maxlength="128" value="${escapeHtml(owner)}" placeholder="${t('Search or select a BD','搜索或选择 BD')}"><button type="button" data-bd-open aria-label="${t('Show BD options','展开 BD 选项')}">⌄</button></span>
    <span id="bd-choices" role="listbox" hidden>${owners.map((name,i)=>`<button type="button" role="option" id="bd-option-${i}" data-bd-value="${escapeHtml(name)}" aria-selected="${name===owner}">${escapeHtml(name)}</button>`).join('')}<span data-bd-empty hidden>${t('No matching BD','没有匹配的 BD')}</span></span></span>
    <small>${t('Select an existing BD. New names cannot be saved here.','请选择已有 BD，不能在此新增名称。')}</small></label>`;
  const editing = Boolean(chosen && !chosen.primary);
  const creating = options.createAccount === true;
  const draft = options.draft;
  const title = creating ? t('New account','新增账号') : t('Edit account','编辑账号');
  const back = `<a href="${base}">${t('Back to list','返回列表')}</a>`;
  const heading = `<div class="row"><h2>${title}${editing ? ' · ' + escapeHtml(chosen!.username) : ''}</h2>${back}</div>`;
  const reauth = `${heading}<p>${t('Confirm your password and authenticator code to continue.','输入你的密码和动态码后继续。')}</p>${form('/security/admin/verify',
    `<input type="hidden" name="selected" value="${escapeHtml(selected)}">
    ${creating ? '<input type="hidden" name="create" value="yes">' : ''}
    ${credentials(options)}${button(t('Verify and continue','验证并继续'))}`, options)}`;
  const rows = accounts.map(account => {
    const manage = `${base}&user=${encodeURIComponent(account.username)}`;
    const action = account.primary
      ? `<a href="${pagePath('/security',options)}">${t('Personal security','个人安全')}</a>`
      : `<a href="${manage}">${t('Manage','管理')}</a>`;
    const history = primary ? `<td><a href="${pagePath('/security/accounts/logins',options)}&user=${encodeURIComponent(account.username)}" aria-label="${t('Login details','登录详情')} · ${escapeHtml(account.username)}">${t('Details','详情')}</a></td>` : '';
    return `<tr><td><strong>${escapeHtml(account.username)}</strong></td>
      <td>${account.primary ? t('Primary','主账号') : account.role === 'admin' ? t('Administrator','管理员') : 'BD'}</td>
      <td>${account.includeInHouse ? t('All data, including UPay in-house','全部数据，含 UPay 自营') : account.role === 'admin' ? t('All BDs, excluding UPay in-house','全部 BD，不含 UPay 自营') : escapeHtml(account.owner)}</td>
      <td>${platformLabels[account.platformAccess]}</td>
      <td>${account.reportExport ? t('Allowed','允许') : '—'}</td>
      <td>${account.viewApiClients ? t('Allowed','允许') : '—'}</td>
      <td>${account.primary ? t('All accounts','所有账号') : account.manageBd ? 'BD' : '—'}</td>
      <td class="state${account.active ? '' : ' off'}">${account.active ? t('Active','启用') : t('Disabled','停用')}</td>
      <td>${account.mfa ? t('Enabled','已开启') : account.requireMfa ? t('Setup required','待绑定') : '—'}</td>
      <td>${date(account.lastLoginAt,options.lang)}</td><td class="account-actions">${action}</td>${history}</tr>`;
  }).join('');
  const create = `${heading}${form('/security/admin/create', `<label>${t('Username','用户名')}
    <input name="username" required maxlength="64" autocomplete="off" value="${escapeHtml(draft?.username ?? '')}"></label>
    ${accountRole(draft?.role,draft?.includeInHouse)}${platformField(draft?.platformAccess ?? 'wallet')}${scope(draft?.owner)}${permissionFields(draft)}
    ${button(t('Create and generate password','创建并生成临时密码'))}`, options)}`;
  const edit = chosen && editing ? (() => {
    const current = draft ?? chosen;
    const target = `<input type="hidden" name="username" value="${escapeHtml(chosen.username)}">`;
    const update = form('/security/admin/update', `${target}${accountRole(current.role,current.includeInHouse)}${platformField(current.platformAccess ?? chosen.platformAccess)}${scope(current.owner)}
      ${permissionFields(current)}<label class="check"><input type="checkbox" name="active" value="yes" ${current.active ? 'checked' : ''}>${t('Account enabled','启用账号')}</label>
      <small>${t('After saving, this user will need to sign in again.','保存后，对方需要重新登录。')}</small>
      ${button(t('Save permissions','保存权限'))}`, options);
    const password = form('/security/admin/reset-password', `${target}
      <p>${t('Generate a new temporary password and sign this account out.','生成新的临时密码，并退出该账号的所有会话。')}</p>
      <label class="check"><input type="checkbox" name="confirm" value="yes" required>${t('Invalidate the current password','确认作废当前密码')}</label>
      ${button(t('Generate temporary password','生成临时密码'),true)}`, options);
    const mfa = form('/security/admin/reset-mfa', `${target}
      <p>${t('Clear the current authenticator and sign this account out.','清除当前验证器绑定，并退出该账号的所有会话。')}</p>
      <label>${t('Reason for reset (optional)','重置原因（选填）')}<input name="reason" minlength="5" maxlength="300" value="${escapeHtml(options.reason ?? '')}"></label>
      <label class="check"><input type="checkbox" name="confirm" value="yes" required>${t('I verified the account owner’s identity','我已核验账号本人身份')}</label>
      ${button(t('Confirm 2FA reset','确认重置 2FA'),true)}`, options);
    return `${heading}${update}<details ${options.reset === 'password' ? 'open' : ''}><summary>${t('Reset password','重置密码')}</summary>${password}</details>
      <details ${options.reset === 'mfa' ? 'open' : ''}><summary>${t('Reset 2FA','重置 2FA')}</summary>${mfa}</details>`;
  })() : '';
  if (creating || editing) {
    const content = creating ? (options.view?.elevated ? create : reauth) : edit;
    return layout(title, `<section class="panel form-panel">${content}</section>
      `, {...options,bdPicker:true}, status);
  }
  const log=audit.map(e=>`<tr><td>${date(e.at,options.lang)}</td><td>${escapeHtml(e.actor)}</td><td>${escapeHtml(e.target)}</td><td>${escapeHtml(eventLabel(e.event,options.lang))}${e.reason?`<small>${escapeHtml(e.reason)}</small>`:''}</td></tr>`).join('');
  const columns = [t('Account','账号'),t('Role','角色'),t('Data scope','数据范围'),t('Platforms','平台'),
    t('Export','导出'),t('API clients','API 客户'),t('Can manage','可管理账号'),t('Status','状态'),'2FA',
    t('Last sign-in (Dubai)','最近登录（迪拜时间）'),t('Actions','操作')];
  if (primary) columns.push(t('Login','登录'));
  return layout(t('Account management','账号管理'), `<section class="panel account-table">
    <div class="row account-actions"><h2>${t('Team accounts','团队账号')}</h2><a class="button" href="${base}&create=1">${t('New account','新增账号')}</a></div>
    <div class="scroll"><table><thead><tr>${columns.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns.length}">${t('No accounts to manage.','暂无可管理的账号。')}</td></tr>`}</tbody></table></div></section>
    ${primary ? `<details class="panel"><summary>${t('Account management history','账号操作记录')}</summary>
      <div class="scroll"><table><thead><tr><th>${t('Time (Dubai)','时间（迪拜）')}</th><th>${t('Actor','操作人')}</th><th>${t('Account','目标账号')}</th><th>${t('Action','操作')}</th></tr></thead>
      <tbody>${log || `<tr><td colspan="4">${t('No activity yet.','暂无操作记录。')}</td></tr>`}</tbody></table></div></details>` : ''}`, options, status);
}
function copyPasswordControl(t: ReturnType<typeof words>) {
  return `<button class="button secondary-button" type="button" data-copy-password
      data-copied="${t('Password copied.','已复制临时密码。')}"
      data-copy-failed="${t('Select the password above and copy it.','请选中上方密码后复制。')}" hidden>${t('Copy password','复制临时密码')}</button>
    <p role="status" data-copy-status></p>`;
}
export function temporaryPasswordPage(username: string, password: string, options: PageOptions): Response {
  const t=words(options.lang);
  return layout(t('Save the temporary password','保存临时密码'),`<section class="panel narrow"><p>${t('Account','账号')}：<strong>${escapeHtml(username)}</strong></p><p>${t('Visible only here. Valid until the account owner changes it or an administrator resets it.','离开此页后无法再次查看。账号本人改密或管理员再次重置前有效。')}</p><pre data-temporary-password>${escapeHtml(password)}</pre>
    ${copyPasswordControl(t)}<p>${t('Share privately with the account owner. They will set a new password at first sign-in.','请私下发给账号本人。对方首次登录时会设置新密码。')}</p><a class="button" href="${pagePath('/security/accounts',options)}">${t('Back to accounts','返回账号管理')}</a></section>`,{...options,copyTemporaryPassword:true});
}
