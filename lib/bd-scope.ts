import { displayedOwner } from "./owner-display";

type DataRow = Record<string, unknown> & { owner?: unknown; name?: unknown };
type Period = Record<string, unknown> & {
  overall?: unknown; details?: unknown; daily?: unknown;
};

const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase();
const sameOwner = (value: unknown, owner: string) =>
  typeof value === "string" && normalize(value) === normalize(owner);

export function isUpayOwner(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const owner = normalize(value);
  return owner === "upay" || owner.startsWith("upay · ");
}
type Platform = "business" | "wallet";
type Scope = { owner: string } | { teamOnly: true };
const records = (value: unknown): DataRow[] =>
  Array.isArray(value) ? value.filter((row): row is DataRow => row !== null && typeof row === "object" && !Array.isArray(row)) : [];

/** Return a new snapshot containing only one BD. Never mutate the published admin copy. */
export function scopedDashboard(snapshot: unknown, platform: Platform, owner: string): Record<string, unknown> | null {
  return sliceDashboard(snapshot, platform, {owner}, false);
}

export function stagingBdDashboard(snapshot: unknown, platform: Platform, owner?: string): Record<string, unknown> | null {
  return sliceDashboard(snapshot, platform, owner === undefined ? {teamOnly:true} : {owner}, true);
}

function sliceDashboard(snapshot: unknown, platform: Platform, scope: Scope, excludeUpay: boolean): Record<string, unknown> | null {
  const inScope = (owner: unknown, name?: unknown) => {
    if (excludeUpay) {
      if (typeof owner !== "string" || !owner.trim() || isUpayOwner(owner) || isUpayOwner(name)) return false;
      // Wallet groups unknown owners into UPay on screen. Apply that same rule before sending data.
      if (platform === "wallet" && isUpayOwner(displayedOwner(platform, owner, typeof name === "string" ? name : ""))) return false;
    }
    return "teamOnly" in scope || sameOwner(owner, scope.owner);
  };
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const publication = snapshot as Record<string, unknown>;
  const source = publication[platform];
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const sourceObject = source as Record<string, unknown>;
  if (!Array.isArray(sourceObject.periods)) return null;
  const periods = sourceObject.periods.map((raw): Period => {
    const period: Period = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Period : {};
    const overall = records(period.overall).filter(row => inScope(row.name));
    const details = records(period.details).filter(row => inScope(row.owner, row.name));
    const daily = Array.isArray(period.daily) ? period.daily.map(rawDay => {
      const day = rawDay && typeof rawDay === "object" && !Array.isArray(rawDay) ? rawDay as Record<string, unknown> : {};
      return { date: day.date, details: records(day.details).filter(row => inScope(row.owner, row.name)) };
    }) : [];
    // Explicit allowlist: future period fields cannot silently disclose other BD data.
    return { id: period.id, label: period.label, start: period.start, end: period.end, overall, details, daily };
  });
  const profiles = records(sourceObject.profiles).filter(row => inScope(row.owner, row.name));
  return {
    environment: publication.environment,
    updatedAt: publication.updatedAt,
    scope,
    [platform]: { periods, profiles },
  };
}
