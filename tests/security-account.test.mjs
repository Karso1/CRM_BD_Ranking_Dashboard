import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const compile = async entry => {
 const output=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm'});
 return import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString('base64')}`);
};
const {AccountService,canonicalUsername}=await compile('lib/security-account.ts');
const crypto=await compile('lib/security-crypto.ts');
const master='test-only-master-key-not-used-by-any-live-account';
const now=Date.UTC(2026,10,25,12,0,0);
const bootstrap={username:'upay',password:'Existing-password-123',role:'admin',primary:true,owner:''};
function fixture(){let state=null;const store={read:()=>structuredClone(state),write:value=>{state=structuredClone(value)}};return {service:new AccountService(store,master,now),read:()=>state,store};}
const personalPassword='Personal-password-456';
function enabled(){
 const f=fixture(), login=f.service.login(bootstrap.password,'test browser',bootstrap);
 const setup=f.service.beginMfa(login.token,'','');
 const otp=crypto.totp(setup.seed);
 const code=otp.generate({timestamp:now});
 const enrolled=f.service.confirmMfa(login.token,code);
 const bound=f.service.changePassword(enrolled.token,bootstrap.password,personalPassword,'');
 const nextCode=otp.generate({timestamp:now+30000});
 return {...f,login,setup,code,bound,enrolled,nextCode};
}

test('password hashing is salted and seeds are authenticated and account-bound',()=>{
 const a=crypto.passwordHash('Tést-password-1234'),b=crypto.passwordHash('Tést-password-1234');
 assert.notEqual(a,b);assert.equal(crypto.passwordMatches('Tést-password-1234',a),true);assert.equal(crypto.passwordMatches('wrong',a),false);
 assert.equal(a.includes('Tést-password'),false);
 const sealed=crypto.encryptSeed('TESTSEED',master,'upay');
 assert.equal(crypto.decryptSeed(sealed,master,'upay'),'TESTSEED');
 assert.throws(()=>crypto.decryptSeed(sealed,master,'other'));
 assert.throws(()=>crypto.decryptSeed(sealed.slice(0,-2)+'xx',master,'upay'));
});
test('TOTP verifies the RFC 6238 SHA1 vector with six-digit truncation',()=>{
 const seed='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
 assert.equal(crypto.totpCounter(seed,'287082',59000),1);
 assert.equal(crypto.totpCounter(seed,'000000',59000),null);
 assert.equal(crypto.totpCounter(seed,'94287082',59000),null);
});
test('delegated BD management respects the manager’s platform access',()=>{
 const delegate={username:'wallet-manager',platformAccess:'wallet'};
 const input={username:'bd',password:'Temporary-password-123',role:'bd',primary:false,owner:'Victor'};
 const update={role:'bd',owner:'Victor',active:true};
 const both=fixture().service;
 both.create(input);
 assert.throws(()=>both.adminUpdate(update,undefined,delegate),/forbidden/);
 assert.throws(()=>both.adminReset('password',undefined,delegate),/forbidden/);
 const wallet=fixture().service;
 assert.equal(wallet.create({...input,platformAccess:'both'},delegate).platformAccess,'wallet');
 assert.equal(wallet.adminUpdate({...update,platformAccess:'business'},undefined,delegate).platformAccess,'wallet');
 assert.ok(wallet.adminReset('password',undefined,delegate).temporary);
});
test('legacy administrator password grants only enrollment, then setup rotates the session',()=>{
 const f=enabled();
 assert.equal(f.login.stage,'enroll');assert.equal(f.service.inspect(f.login.token),null);
 assert.equal(f.service.inspect(f.bound.token).stage,'full');
 assert.equal(f.enrolled.stage,'change');assert.equal(f.read().recovery,undefined);
 assert.equal(JSON.stringify(f.read()).includes(f.setup.seed),false);
 const view=f.service.inspect(f.bound.token);
 assert.equal(Object.hasOwn(view,'hash'),false);assert.equal(Object.hasOwn(view,'seed'),false);
 assert.throws(()=>f.service.disableMfa(f.bound.token,bootstrap.password,f.nextCode),/mfa-required/);
 assert.throws(()=>f.service.adminUpdate({role:'bd',owner:'Other',active:false}),/primary-protected/);
 assert.throws(()=>f.service.adminReset('mfa'),/primary-protected/);
});
test('password is insufficient after enrollment, codes cannot be replayed, and retired recovery codes are rejected',()=>{
 const f=enabled(),pending=f.service.login(personalPassword,'another browser',bootstrap);
 assert.equal(pending.stage,'challenge');
 assert.throws(()=>f.service.verify(pending.token,f.code),/code/);
 const retiredCode = 'A1B2C3D4-A1B2C3D4';
 f.store.write({...f.read(), recovery:[crypto.digest(retiredCode.replace('-',''))]});
 assert.throws(()=>f.service.verify(pending.token,retiredCode),/code/);
 const full=f.service.verify(pending.token,f.nextCode);assert.equal(full.stage,'full');
 const other=f.service.login(personalPassword,'third browser',bootstrap);
 assert.throws(()=>f.service.verify(other.token,f.nextCode),/code/);
 assert.equal(f.service.inspect(other.token).stage,'challenge');
});
test('password change revokes all old sessions and never falls back to the legacy password',()=>{
 const f=enabled();
 const next=f.service.changePassword(f.bound.token,personalPassword,'A-new-personal-password-456',f.nextCode);
 assert.equal(f.service.inspect(f.bound.token),null);assert.equal(f.service.inspect(next.token).stage,'full');
 assert.throws(()=>f.service.login(personalPassword,'old password',bootstrap),/credentials/);
 assert.equal(f.service.login('A-new-personal-password-456','new password',bootstrap).stage,'challenge');
});
test('disable and role/scope changes revoke sessions; each account keeps independent state',()=>{
 const f=fixture(),bd={username:'katrina',password:'BD-password-123',role:'bd',primary:false,owner:'Katrina'};
 const first=f.service.login(bd.password,'browser one',bd),second=f.service.login(bd.password,'browser two',bd);
 assert.equal(first.stage,'full');f.service.revoke(first.token,'others');assert.equal(f.service.inspect(second.token),null);
 f.service.adminUpdate({role:'bd',owner:'Victor',active:false});assert.equal(f.service.inspect(first.token),null);
 assert.throws(()=>f.service.login(bd.password,'browser',bd),/credentials/);
 f.service.adminUpdate({role:'bd',owner:'Victor',active:true});
 const active=f.service.login(bd.password,'browser',bd);assert.equal(f.service.inspect(active.token).owner,'Victor');
 assert.equal(f.service.summary().owner,'Victor');
 const other=fixture();assert.equal(other.service.summary(),null);
});
test('team credentials still require a change and retain MFA after 24 hours',()=>{
 const f=enabled(),resetTarget=fixture();
 resetTarget.service.create({username:'newbd',password:'Temporary-password-123',role:'bd',primary:false,owner:'Katrina'});
 const later=new AccountService(resetTarget.store,master,now+2*86400000);
 const temporary=later.login('Temporary-password-123','new browser');assert.equal(temporary.stage,'change');
 assert.throws(()=>later.changePassword(temporary.token,'Temporary-password-123','short',''),/password-length/);
 const full=later.changePassword(temporary.token,'Temporary-password-123','Six!42','');assert.equal(full.stage,'full');
 assert.throws(()=>later.login('Temporary-password-123','old browser'),/credentials/);
 assert.equal(later.login('Six!42','later browser').stage,'full');
 const admin=fixture(),adminBootstrap={...bootstrap,username:'manager',primary:false};
 const first=admin.service.login(adminBootstrap.password,'browser',adminBootstrap),setup=admin.service.beginMfa(first.token,'','');
 const bound=admin.service.confirmMfa(first.token,crypto.totp(setup.seed).generate({timestamp:now}));
 const reset=admin.service.adminReset('password');assert.equal(admin.service.inspect(bound.token),null);
 assert.equal(admin.service.login(reset.temporary,'reset browser').stage,'challenge');
 assert.throws(()=>admin.service.login(adminBootstrap.password,'old browser',adminBootstrap),/credentials/);
 const afterTwoDays=new AccountService(admin.store,master,now+2*86400000);
 assert.equal(afterTwoDays.login(reset.temporary,'later browser').stage,'challenge');
 assert.equal(f.service.inspect(f.bound.token).stage,'full');
});
test('an already issued password honors its stored expiration, including primary recovery',()=>{
 const f=enabled();
 const recovered=f.service.recoverPrimaryFromDevice('fixture-nonce',now,bootstrap);
 const late=new AccountService(f.store,master,now+3600_000);
 assert.throws(()=>late.login(recovered.temporary,'late browser'),/credentials/);
 const existing=fixture();
 existing.service.create({username:'legacybd',password:'Temporary-password-123',role:'bd',primary:false,owner:'Katrina'});
 existing.store.write({...existing.read(),temporaryExpiresAt:now+86400_000});
 const nextDay=new AccountService(existing.store,master,now+86400_000);
 assert.throws(()=>nextDay.login('Temporary-password-123','late browser'),/credentials/);
});
test('second-factor failures are limited across password retries; manager elevation expires',()=>{
 const f=enabled();
 for(let i=0;i<5;i++){
  const pending=f.service.login(personalPassword,'browser',bootstrap);
  assert.throws(()=>f.service.verify(pending.token,'not-a-code'),/code/);
 }
 assert.throws(()=>f.service.login(personalPassword,'browser',bootstrap),/limited/);
 const g=enabled();assert.throws(()=>g.service.assertManager(g.bound.token),/reauth/);
 g.service.elevate(g.bound.token,personalPassword,g.nextCode);g.service.assertManager(g.bound.token);
 assert.throws(()=>new AccountService(g.store,master,now+6*60000).assertManager(g.bound.token),/reauth/);
});
test('account names are canonical and cannot shadow the primary account through case differences',()=>{
 assert.equal(canonicalUsername('  UPay  '),'upay');assert.throws(()=>canonicalUsername('../admin'),/username/);
 const f=fixture(),view=f.service.summary(bootstrap);assert.equal(view.username,'upay');assert.equal(Object.hasOwn(view,'password'),false);
});

test('lifecycle defaults closed for legacy and new accounts; primary grants, revokes and blocks delegation',()=>{
 const f=fixture();
 assert.equal(f.service.summary(bootstrap).viewLifecycle,true);
 const input={username:'reviewer',password:'Temporary-password-123',role:'bd',primary:false,owner:'Victor',platformAccess:'wallet'};
 const v=f.service.create(input);
 assert.equal(v.viewLifecycle,false);
 assert.equal(f.service.adminUpdate({role:'bd',owner:'Victor',active:true,platformAccess:'wallet',viewLifecycle:true}).viewLifecycle,true);
 assert.throws(()=>f.service.adminUpdate({role:'bd',owner:'Victor',active:true,viewLifecycle:true},undefined,{username:'manager',platformAccess:'both'}),/forbidden/);
 delete f.read().viewLifecycle;
 assert.equal(f.service.summary().viewLifecycle,false);
 assert.equal(f.service.adminUpdate({role:'bd',owner:'Victor',active:true,viewLifecycle:false}).viewLifecycle,false);
});
