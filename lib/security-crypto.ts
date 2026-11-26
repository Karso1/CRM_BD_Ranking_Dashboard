import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';

export const randomToken = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function equal(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(digest(a), 'hex'), Buffer.from(digest(b), 'hex'));
}
export function passwordHash(password: string): string {
  const salt = randomBytes(16).toString('base64url');
  const hash = scryptSync(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString('base64url');
  return `scrypt-v1$${salt}$${hash}`;
}
export function passwordMatches(password: string, stored: string): boolean {
  const [version, salt, hash, extra] = stored.split('$');
  if (version !== 'scrypt-v1' || !salt || !hash || extra) return false;
  const actual = scryptSync(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString('base64url');
  return equal(actual, hash);
}
function encryptionKey(master: string): Buffer {
  if (master.length < 16) throw new Error('Security configuration unavailable.');
  return createHmac('sha256', master).update('upay-staging-mfa-encryption-v1').digest();
}
export function encryptSeed(seed: string, master: string, username: string): string {
  const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(master), nonce);
  cipher.setAAD(Buffer.from(username));
  const encrypted = Buffer.concat([cipher.update(seed, 'utf8'), cipher.final()]);
  return [nonce, cipher.getAuthTag(), encrypted].map(x => x.toString('base64url')).join('.');
}
export function decryptSeed(sealed: string, master: string, username: string): string {
  const [nonce, tag, ciphertext] = sealed.split('.').map(x => Buffer.from(x, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(master), nonce);
  decipher.setAAD(Buffer.from(username)); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
export const newSeed = () => new Secret({ size: 20 }).base32;
export function totp(seed: string, username = 'test'): TOTP {
  return new TOTP({ issuer: process.env.NEXT_PUBLIC_DEPLOYMENT_ENV === 'production' ? 'UPay' : 'UPay Test', label: username, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(seed) });
}
export function totpCounter(seed: string, code: string, now: number): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const delta = totp(seed).validate({ token: code, timestamp: now, window: 1 });
  return delta === null ? null : Math.floor(now / 30000) + delta;
}
export const csrfToken = (token: string, master: string) => createHmac('sha256', master).update(`upay-security-csrf-v1:${token}`).digest('base64url');
