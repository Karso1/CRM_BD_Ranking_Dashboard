import { includesPlatform, type PlatformAccess } from './platform-access';
import { isUpayOwner } from "./bd-scope";
import { decryptSeed, digest, encryptSeed, equal, newSeed, passwordHash, passwordMatches, randomToken, totpCounter } from './security-crypto';

export type AccountRole = 'admin' | 'bd';
export type AccountDelegate = { username: string; platformAccess: PlatformAccess };
type PermissionFlags = { platformAccess?: PlatformAccess; reportExport?: boolean; manageBd?: boolean; includeInHouse?: boolean; viewLifecycle?: boolean; viewApiClients?: boolean };
export type AccountUpdate = PermissionFlags & { role: AccountRole; owner: string; active: boolean };
export type AccountBootstrap = PermissionFlags & { username: string; password: string; role: AccountRole; primary: boolean; owner: string };
export type Stage = 'challenge' | 'enroll' | 'change' | 'full';
type Session = { hash: string; stage: Stage; createdAt: number; expiresAt: number; agent: string; mfaAt: number; elevatedAt: number };
export type Audit = { at: number; event: string; actor: string; target: string; reason?: string };
export type LoginOutcome = 'success' | 'failure';
export type LoginEvent = { at: number; outcome: LoginOutcome; ip?: string | null };
export const LOGIN_HISTORY_LIMIT = 200;
export type AccountState = PermissionFlags & {
  username: string; role: AccountRole; primary: boolean; owner: string; active: boolean; hash: string;
  mustChange: boolean; temporaryExpiresAt: number; requireMfa: boolean; seed: string | null; lastCounter: number;
  deviceRecoveryRequests?: { nonce: string; expiresAt: number }[];
  usedPrimaryRecoveryDigests?: string[];
  recovery?: string[]; initialPasswordChanged?: boolean; enrollment: { seed: string; session: string; expiresAt: number } | null;
  sessions: Session[]; failures: number[]; audit: Audit[]; lastLoginAt: number;
};
export type AccountView = { platformAccess: PlatformAccess; username: string; role: AccountRole; primary: boolean; owner: string; active: boolean; mfa: boolean; requireMfa: boolean; mustChange: boolean; lastLoginAt: number; reportExport: boolean; manageBd: boolean; includeInHouse: boolean; viewLifecycle: boolean; viewApiClients: boolean };
export type SessionView = AccountView & { stage: Stage; expiresAt: number; needsCode: boolean; elevated: boolean; sessions: { id: string; agent: string; createdAt: number; current: boolean }[]; audit: Audit[] };
export interface AccountStorage {
  read(): AccountState | null;
  write(value: AccountState, login?: LoginEvent): void;
  recordLogin?(event: LoginEvent): void;
}
export class SecurityError extends Error {
  constructor(public code: string) { super(code); }
}
export function canonicalUsername(value: string): string {
  const name = value.normalize('NFKC').trim().toLowerCase();
  if (!/^[\p{L}\p{N}._@+\-]{1,64}$/u.test(name)) throw new SecurityError('username');
  return name;
}
function validPassword(value: string): void {
  if (value.length < 6 || value.length > 128) throw new SecurityError('password-length');
}

/** One instance per username. All state transitions are synchronous and persisted
 * before returning, so factor consumption and revocation are atomic in a DO. */
export class AccountService {
  constructor(private store: AccountStorage, private master: string, private now = Date.now()) {}
  private state(): AccountState {
    const state = this.store.read();
    if (!state) throw new SecurityError('credentials');
    delete state.recovery;
    state.sessions = state.sessions.filter(s => s.expiresAt > this.now);
    state.failures = state.failures.filter(t => t > this.now - 15 * 60_000);
    if (state.enrollment && state.enrollment.expiresAt <= this.now) state.enrollment = null;
    return state;
  }
  private save(state: AccountState, login?: LoginOutcome, ip?: string): void {
    this.store.write(state, login ? { at: this.now, outcome: login, ip } : undefined);
  }
  private record(state: AccountState, event: string, actor = state.username): void {
    state.audit = [{ at: this.now, event, actor, target: state.username }, ...state.audit].slice(0, 100);
  }
  private view(state: AccountState): AccountView {
    return { platformAccess: state.primary ? 'both' : state.platformAccess ?? 'both', username: state.username, role: state.role, primary: state.primary, owner: state.owner, active: state.active, mfa: !!state.seed, requireMfa: state.requireMfa, mustChange: state.mustChange, lastLoginAt: state.lastLoginAt, reportExport: state.primary || state.reportExport === true, viewLifecycle: state.primary || state.viewLifecycle === true, viewApiClients: state.primary || state.viewApiClients === true, includeInHouse: state.primary || (state.role === 'admin' && state.includeInHouse === true), manageBd: state.primary || (state.role === 'admin' && state.manageBd === true) };
  }
  private limit(state: AccountState): void { if (state.failures.length >= 5) throw new SecurityError('limited'); }
  private failure(state: AccountState, code = 'credentials', duringLogin = false, ip?: string): never {
    state.failures.push(this.now); this.save(state, duringLogin ? 'failure' : undefined, ip); throw new SecurityError(code);
  }
  private factor(state: AccountState, supplied: string): boolean {
    this.limit(state);
    if (!state.seed) return false;
    const code = supplied.trim();
    const counter = totpCounter(decryptSeed(state.seed, this.master, state.username), code, this.now);
    if (counter !== null && counter > state.lastCounter) { state.lastCounter = counter; return true; }
    return false;
  }
  private session(state: AccountState, token: string, full = false): Session {
    if (!state.active) throw new SecurityError('session');
    const result = state.sessions.find(s => equal(s.hash, digest(token)));
    if (!result || (full && result.stage !== 'full')) throw new SecurityError('session');
    return result;
  }
  private issue(state: AccountState, stage: Stage, agent: string, mfaAt = 0): { token: string; stage: Stage; expiresAt: number } {
    const token = randomToken(), life = stage === 'full' ? (state.role === 'admin' ? 8 * 3600_000 : 7 * 86400_000) : 15 * 60_000;
    const expiresAt = this.now + life;
    state.sessions.push({ hash: digest(token), stage, expiresAt, createdAt: this.now, agent: agent.slice(0, 160), mfaAt, elevatedAt: 0 });
    state.sessions = state.sessions.slice(-20);
    if (stage === 'full') state.lastLoginAt = this.now;
    return { token, stage, expiresAt };
  }
  private afterPassword(state: AccountState): Stage {
    return state.seed ? 'challenge' : state.requireMfa ? 'enroll' : state.mustChange ? 'change' : 'full';
  }
  private afterMfa(state: AccountState): Stage { return state.mustChange ? 'change' : 'full'; }
  private needsCode(state: AccountState, session: Session): boolean {
    return Boolean(state.seed && !(session.stage === 'change' && session.mfaAt > this.now - 5 * 60_000));
  }
  private reauthenticate(state: AccountState, token: string, password: string, code: string, ip?: string): Session {
    const session = this.session(state, token);
    this.limit(state);
    if (!passwordMatches(password, state.hash)) this.failure(state, 'credentials', session.stage === 'change', ip);
    if (this.needsCode(state, session) && !this.factor(state, code)) this.failure(state, 'code', session.stage === 'change', ip);
    if (state.seed) session.mfaAt = this.now;
    state.failures = [];
    return session;
  }
  summary(bootstrap?: AccountBootstrap): AccountView | null {
    const state = this.store.read();
    if (state) return this.view(state);
    return bootstrap ? { platformAccess: bootstrap.primary ? 'both' : bootstrap.platformAccess ?? 'both', username: canonicalUsername(bootstrap.username), role: bootstrap.role, primary: bootstrap.primary, owner: bootstrap.owner, active: true, mfa: false, requireMfa: bootstrap.role === 'admin', mustChange: false, lastLoginAt: 0, reportExport: bootstrap.primary, manageBd: bootstrap.primary, includeInHouse:bootstrap.primary, viewLifecycle:bootstrap.primary, viewApiClients:bootstrap.primary } : null;
  }
  private initialize(input: AccountBootstrap, temporary = false): AccountState {
    if (this.store.read()) throw new SecurityError('exists');
    return { username: canonicalUsername(input.username), role: input.role, primary: input.primary, owner: input.role === 'bd' ? input.owner : '', active: true,
      hash: passwordHash(input.password), mustChange: temporary || input.role === 'admin', temporaryExpiresAt: 0,
      platformAccess: input.platformAccess ?? 'both', reportExport: input.reportExport === true, viewLifecycle: input.viewLifecycle === true, viewApiClients: input.viewApiClients === true, includeInHouse: input.role === 'admin' && input.includeInHouse === true, manageBd: input.role === 'admin' && input.manageBd === true,
      requireMfa: input.role === 'admin', seed: null, lastCounter: -1, enrollment: null, sessions: [], failures: [], audit: [], lastLoginAt: 0 };
  }
  create(input: AccountBootstrap, delegate?: AccountDelegate): AccountView {
    if (input.role === 'bd' && isUpayOwner(input.owner)) throw new SecurityError('owner-internal');
    if (delegate && (input.role !== 'bd' || input.reportExport || input.manageBd || input.includeInHouse || input.viewLifecycle || input.viewApiClients)) throw new SecurityError('forbidden');
    const state = this.initialize({ ...input, primary: false, platformAccess: delegate?.platformAccess ?? input.platformAccess }, true); this.record(state, 'account-created', delegate?.username ?? 'upay'); this.save(state); return this.view(state);
  }
  login(password: string, agent: string, bootstrap?: AccountBootstrap, ip?: string) {
    let state = this.store.read();
    if (!state) {
      if (!bootstrap) throw new SecurityError('credentials');
      if (!equal(password, bootstrap.password)) {
        this.store.recordLogin?.({ at: this.now, outcome: 'failure', ip });
        throw new SecurityError('credentials');
      }
      state = this.initialize(bootstrap); this.record(state, 'account-migrated');
    } else state = this.state();
    this.limit(state);
    if (!state.active || (state.temporaryExpiresAt && state.temporaryExpiresAt <= this.now) || !passwordMatches(password, state.hash)) this.failure(state, 'credentials', true, ip);
    // Older staging accounts may already have 2FA but still use their original password.
    if (state.role === 'admin' && bootstrap && state.initialPasswordChanged === undefined && !state.mustChange) {
      state.initialPasswordChanged = !equal(password, bootstrap.password);
      if (!state.initialPasswordChanged) state.mustChange = true;
    }
    // Preserve failures until the second factor succeeds; password alone must not reset the OTP limit.
    const stage = this.afterPassword(state);
    if (stage === 'full') state.failures = [];
    const result = this.issue(state, stage, agent); this.record(state, 'password-accepted');
    this.save(state, result.stage === 'full' ? 'success' : undefined, ip);
    return result;
  }
  inspect(token: string): SessionView | null {
    try {
      const state = this.state(), session = this.session(state, token);
      return { ...this.view(state), stage: session.stage, expiresAt: session.expiresAt, needsCode: this.needsCode(state, session), elevated: session.elevatedAt > this.now - 5 * 60_000,
        sessions: state.sessions.filter(s => s.stage === 'full').map(s => ({ id: s.hash, agent: s.agent, createdAt: s.createdAt, current: s.hash === session.hash })), audit: state.audit };
    } catch (error) { if (error instanceof SecurityError) return null; throw error; }
  }
  verify(token: string, code: string, ip?: string) {
    const state = this.state(), session = this.session(state, token);
    if (session.stage !== 'challenge') throw new SecurityError('session');
    if (!this.factor(state, code)) this.failure(state, 'code', true, ip);
    state.failures = []; state.sessions = state.sessions.filter(s => s.hash !== session.hash);
    const result = this.issue(state, this.afterMfa(state), session.agent, this.now); this.record(state, 'mfa-login');
    this.save(state, result.stage === 'full' ? 'success' : undefined, ip);
    return result;
  }
  beginMfa(token: string, password: string, code: string) {
    const state = this.state(), session = this.session(state, token);
    if (session.stage !== 'enroll' && session.stage !== 'full') throw new SecurityError('session');
    if (session.stage === 'full') this.reauthenticate(state, token, password, code);
    const seed = newSeed(); state.enrollment = { seed: encryptSeed(seed, this.master, state.username), session: session.hash, expiresAt: this.now + 10 * 60_000 };
    this.record(state, 'mfa-enrollment-started'); this.save(state); return { seed, username: state.username };
  }
  pendingMfa(token: string): string {
    const state=this.state(),session=this.session(state,token),pending=state.enrollment;
    if(!pending||pending.session!==session.hash)throw new SecurityError('enrollment');
    return decryptSeed(pending.seed,this.master,state.username);
  }
  confirmMfa(token: string, code: string, ip?: string) {
    const state = this.state(), session = this.session(state, token), pending = state.enrollment;
    this.limit(state);
    if (!pending || pending.session !== session.hash) throw new SecurityError('enrollment');
    const counter = totpCounter(decryptSeed(pending.seed, this.master, state.username), code.trim(), this.now);
    if (counter === null) this.failure(state, 'code', session.stage === 'enroll', ip);
    state.seed = pending.seed; state.lastCounter = counter;
    state.enrollment = null; state.sessions = []; state.failures = [];
    const result = this.issue(state, this.afterMfa(state), session.agent, this.now); this.record(state, 'mfa-enabled');
    this.save(state, session.stage === 'enroll' && result.stage === 'full' ? 'success' : undefined, ip);
    return result;
  }
  changePassword(token: string, password: string, next: string, code: string, ip?: string) {
    validPassword(next);
    const state = this.state(), session = this.session(state, token);
    if (session.stage !== 'full' && session.stage !== 'change') throw new SecurityError('session');
    this.reauthenticate(state, token, password, code, ip);
    if (passwordMatches(next, state.hash)) throw new SecurityError('password-same');
    state.hash = passwordHash(next); state.mustChange = false; state.initialPasswordChanged = true; state.temporaryExpiresAt = 0; state.sessions = []; state.enrollment = null;
    const result = this.issue(state, state.requireMfa && !state.seed ? 'enroll' : 'full', session.agent, session.mfaAt);
    this.record(state, 'password-changed');
    this.save(state, session.stage === 'change' && result.stage === 'full' ? 'success' : undefined, ip);
    return result;
  }
  elevate(token: string, password: string, code: string) {
    const state = this.state(); this.session(state, token, true);
    const session = this.reauthenticate(state, token, password, code);
    if (!this.view(state).manageBd || !state.seed) throw new SecurityError('forbidden');
    session.elevatedAt = this.now; this.record(state, 'admin-verified'); this.save(state);
  }
  assertManager(token: string, requireRecentVerification = true): void {
    const state = this.state(), session = this.session(state, token, true);
    if (!this.view(state).manageBd || !state.seed) throw new SecurityError('forbidden');
    if (requireRecentVerification && session.elevatedAt <= this.now - 5 * 60_000) throw new SecurityError('reauth');
  }
  disableMfa(token: string, password: string, code: string) {
    const state = this.state(), session = this.session(state, token, true);
    if (state.requireMfa || state.role === 'admin') throw new SecurityError('mfa-required');
    this.reauthenticate(state, token, password, code); state.seed = null; state.enrollment = null; state.sessions = [];
    const result = this.issue(state, 'full', session.agent); this.record(state, 'mfa-disabled'); this.save(state); return result;
  }
  revoke(token: string, id: string | 'others' | 'all') {
    const state = this.state(), session = this.session(state, token);
    state.sessions = state.sessions.filter(s => id === 'others' ? s.hash === session.hash : id === 'all' ? false : s.hash !== id);
    this.record(state, id === 'others' ? 'other-sessions-revoked' : 'session-revoked'); this.save(state);
  }
  adminUpdate(input: AccountUpdate, bootstrap?: AccountBootstrap, delegate?: AccountDelegate): AccountView {
    const state = this.store.read() ?? (bootstrap ? this.initialize(bootstrap) : this.state());
    if (state.primary) throw new SecurityError('primary-protected');
    if (delegate && (!includesPlatform(delegate.platformAccess, this.view(state).platformAccess) || state.role !== 'bd' || input.role !== 'bd' || input.reportExport || input.manageBd || input.includeInHouse || input.viewLifecycle || input.viewApiClients)) throw new SecurityError('forbidden');
    if (!delegate) {
      state.platformAccess = input.platformAccess ?? state.platformAccess;
      state.reportExport = input.reportExport === true;
      state.viewApiClients = input.viewApiClients === true;
      state.viewLifecycle = input.viewLifecycle === true;
      state.includeInHouse = input.role === 'admin' && input.includeInHouse === true;
      state.manageBd = input.role === 'admin' && input.manageBd === true;
    }
    if (input.role === 'bd' && isUpayOwner(input.owner)) throw new SecurityError('owner-internal');
    if (input.role === 'bd' && (!input.owner.trim() || input.owner.length > 128)) throw new SecurityError('owner');
    state.role = input.role; state.owner = input.role === 'bd' ? input.owner.trim() : ''; state.active = input.active; state.requireMfa = input.role === 'admin';
    state.sessions = []; state.enrollment = null; this.record(state, 'account-updated', delegate?.username ?? 'upay'); this.save(state); return this.view(state);
  }
  recoverPrimaryFromDevice(nonce: string, timestamp: number, bootstrap: AccountBootstrap) {
    const windowMs = 120_000;
    if (!Number.isSafeInteger(timestamp) || Math.abs(this.now - timestamp) >= windowMs) {
      throw new SecurityError('primary-recovery-expired');
    }
    const state = this.store.read() ?? this.initialize(bootstrap, true);
    if (!state.primary || state.role !== 'admin' || !state.active) throw new SecurityError('primary-recovery-unavailable');

    const recent = (state.deviceRecoveryRequests ?? []).filter(request => request.expiresAt > this.now);
    if (recent.some(request => request.nonce === nonce)) throw new SecurityError('primary-recovery-replay');

    const temporary = randomToken();
    state.hash = passwordHash(temporary);
    state.mustChange = true;
    state.requireMfa = true;
    state.temporaryExpiresAt = this.now + 3600_000;
    state.deviceRecoveryRequests = [...recent, {nonce,expiresAt:timestamp + windowMs}];
    delete state.usedPrimaryRecoveryDigests;
    state.seed = null;
    state.lastCounter = -1;
    state.sessions = [];
    state.enrollment = null;
    state.failures = [];
    this.record(state, 'primary-device-recovery');
    this.save(state);
    return { username: state.username, temporary };
  }
  adminReset(kind: 'password' | 'mfa', bootstrap?: AccountBootstrap, delegate?: AccountDelegate) {
    const state = this.store.read() ?? (bootstrap ? this.initialize(bootstrap) : this.state());
    if (state.primary) throw new SecurityError('primary-protected');
    if (delegate && (state.role !== 'bd' || !includesPlatform(delegate.platformAccess, this.view(state).platformAccess))) throw new SecurityError('forbidden');
    state.sessions = []; state.enrollment = null; let temporary = '';
    if (kind === 'password') { temporary = randomToken(); state.hash = passwordHash(temporary); state.mustChange = true; state.temporaryExpiresAt = 0; }
    else { state.seed = null; state.lastCounter = -1; }
    state.failures = []; this.record(state, kind === 'password' ? 'password-reset' : 'mfa-reset', delegate?.username ?? 'upay'); this.save(state); return { temporary };
  }
}
