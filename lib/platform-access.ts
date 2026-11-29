export type Platform = 'business' | 'wallet';
export type PlatformAccess = Platform | 'both';

export function isPlatformAccess(value: unknown): value is PlatformAccess {
  return value === 'business' || value === 'wallet' || value === 'both';
}

export function includesPlatform(access: PlatformAccess, requested: PlatformAccess): boolean {
  return access === 'both' || access === requested;
}
