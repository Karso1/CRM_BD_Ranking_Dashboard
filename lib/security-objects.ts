import { createPublicKey, verify } from 'node:crypto';
import { DurableObject } from 'cloudflare:workers';
import { AccountService, canonicalUsername, LOGIN_HISTORY_LIMIT, SecurityError, type AccountBootstrap, type AccountDelegate, type AccountUpdate, type AccountState, type Audit, type LoginEvent } from './security-account';

/** Account credentials, factors and sessions are coordinated per account. */
export class UPaySecurityAccount extends DurableObject<Cloudflare.Env> {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS account (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)');
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS login_history (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('success', 'failure')), ip TEXT)");
    const columns = ctx.storage.sql.exec<{ name: string }>('PRAGMA table_info(login_history)').toArray();
    if (!columns.some(column => column.name === 'ip')) ctx.storage.sql.exec('ALTER TABLE login_history ADD COLUMN ip TEXT');
  }
  private appendLogin(event: LoginEvent) {
    const sql = this.ctx.storage.sql;
    sql.exec('INSERT INTO login_history(at,outcome,ip) VALUES(?,?,?)', event.at, event.outcome, event.ip ?? null);
    sql.exec('DELETE FROM login_history WHERE id <= (SELECT MAX(id) FROM login_history) - ?', LOGIN_HISTORY_LIMIT);
  }
  private service() {
    const sql = this.ctx.storage.sql;
    return new AccountService({
      read: () => { const rows = sql.exec<{ value: string }>('SELECT value FROM account WHERE id=1').toArray(); return rows.length ? JSON.parse(rows[0].value) as AccountState : null; },
      write: (value, login) => this.ctx.storage.transactionSync(() => {
        sql.exec('INSERT INTO account(id,value) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value', JSON.stringify(value));
        if (login) this.appendLogin(login);
      }),
      recordLogin: event => this.ctx.storage.transactionSync(() => this.appendLogin(event)),
    }, this.env.DASHBOARD_SESSION_SECRET);
  }
  summary(bootstrap?: AccountBootstrap) { return this.service().summary(bootstrap); }
  loginHistory(): LoginEvent[] {
    return this.ctx.storage.sql.exec<LoginEvent>('SELECT at,outcome,ip FROM login_history ORDER BY id DESC LIMIT ?', LOGIN_HISTORY_LIMIT).toArray();
  }
  create(input: AccountBootstrap, delegate?: AccountDelegate) { return this.service().create(input, delegate); }
  login(password: string, agent: string, bootstrap?: AccountBootstrap, ip?: string) { return this.service().login(password, agent, bootstrap, ip); }
  inspect(token: string) { return this.service().inspect(token); }
  verify(token: string, code: string, ip?: string) { return this.service().verify(token, code, ip); }
  beginMfa(token: string, password: string, code: string) { return this.service().beginMfa(token, password, code); }
  pendingMfa(token: string) { return this.service().pendingMfa(token); }
  confirmMfa(token: string, code: string, ip?: string) { return this.service().confirmMfa(token, code, ip); }
  changePassword(token: string, password: string, next: string, code: string, ip?: string) { return this.service().changePassword(token, password, next, code, ip); }
  elevate(token: string, password: string, code: string) { return this.service().elevate(token, password, code); }
  assertManager(token: string, requireRecentVerification = true) { return this.service().assertManager(token, requireRecentVerification); }
  disableMfa(token: string, password: string, code: string) { return this.service().disableMfa(token, password, code); }
  revoke(token: string, id: string) { return this.service().revoke(token, id); }
  adminUpdate(input: AccountUpdate, bootstrap?: AccountBootstrap, delegate?: AccountDelegate) { return this.service().adminUpdate(input, bootstrap, delegate); }
  recoverPrimaryFromDevice(timestamp: string, nonce: string, signature: string, bootstrap: AccountBootstrap) {
    const environment = this.env.SECURITY_ENVIRONMENT === 'production' ? 'production' : 'staging';
    const keys = this.env as Cloudflare.Env & {PRODUCTION_PRIMARY_DEVICE_RECOVERY_PUBLIC_KEY?:string; STAGING_PRIMARY_DEVICE_RECOVERY_PUBLIC_KEY?:string};
    const encoded = environment === 'production' ? keys.PRODUCTION_PRIMARY_DEVICE_RECOVERY_PUBLIC_KEY : keys.STAGING_PRIMARY_DEVICE_RECOVERY_PUBLIC_KEY;
    if (!encoded) throw new SecurityError('primary-recovery-unavailable');
    if (!/^\d{13}$/.test(timestamp) || !/^[A-Za-z0-9_-]{22}$/.test(nonce)
        || !/^[A-Za-z0-9_-]{86}$/.test(signature)) throw new SecurityError('primary-recovery-unauthorized');
    const publicKey = createPublicKey({key:Buffer.from(encoded,'base64'),format:'der',type:'spki'});
    const message = Buffer.from(`UPay/${environment}/primary-recovery/v1\n${timestamp}\n${nonce}`);
    if (publicKey.asymmetricKeyType !== 'ed25519' || !verify(null,message,publicKey,Buffer.from(signature,'base64url'))) {
      throw new SecurityError('primary-recovery-unauthorized');
    }
    return this.service().recoverPrimaryFromDevice(nonce, Number(timestamp), bootstrap);
  }
  adminReset(kind: 'password' | 'mfa', bootstrap?: AccountBootstrap, delegate?: AccountDelegate) { return this.service().adminReset(kind, bootstrap, delegate); }
}

/** Directory is used only for account administration, never the data-request gate. */
export class UPayAccountDirectory extends DurableObject<Cloudflare.Env> {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS names (username TEXT PRIMARY KEY)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT NOT NULL)');
  }
  register(names: string[]) {
    if (names.length > 100) throw new SecurityError('account-limit');
    this.ctx.storage.transactionSync(() => {
      for (const name of names) this.ctx.storage.sql.exec('INSERT OR IGNORE INTO names(username) VALUES(?)', canonicalUsername(name));
      const count = this.ctx.storage.sql.exec<{ count: number }>('SELECT COUNT(*) AS count FROM names').one().count;
      if (count > 100) throw new SecurityError('account-limit');
    });
  }
  list(): string[] { return this.ctx.storage.sql.exec<{ username: string }>('SELECT username FROM names ORDER BY username').toArray().map(x => x.username); }
  exists(name: string): boolean { return this.ctx.storage.sql.exec('SELECT username FROM names WHERE username=?', canonicalUsername(name)).toArray().length === 1; }
  log(event: Audit) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('INSERT INTO events(value) VALUES(?)', JSON.stringify(event));
      this.ctx.storage.sql.exec('DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY id DESC LIMIT 200)');
    });
  }
  audit(): Audit[] { return this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM events ORDER BY id DESC LIMIT 80').toArray().map(x => JSON.parse(x.value)); }
}
