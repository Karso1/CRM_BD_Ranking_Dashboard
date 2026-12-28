export type ProfileMeta = {batch: string; count: number; matched: number};
export type Match = "parent" | "master" | "exception" | "unmapped" | "missing";
export type Profile = [string, string, string, string, Match, number | null, number[], [string, number, number][], [string, string][]];
export type ProfileBatch = {end: string; applicationDays: string[]; rows: Profile[]};

export async function readProfileBatch(file: File, end: string, meta: ProfileMeta): Promise<ProfileBatch> {
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  if (hash !== meta.batch) throw new Error("Profile batch mismatch");
  const data = JSON.parse(new TextDecoder().decode(bytes)) as ProfileBatch;
  if (data.end !== end || data.rows.length !== meta.count) throw new Error("Invalid profile metadata");
  return data;
}

export const changeGroups = ["both", "prior", "current"] as const;
export type ChangeGroup = typeof changeGroups[number];
export type SpendChange = {
  uid: string; bd: string; agent: string; group: ChangeGroup; prior: number; current: number; delta: number;
};

export const shiftDay = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);

export function spendingChanges(rows: Profile[], end: string, days: number): SpendChange[] {
  const start = shiftDay(end, 1 - days);
  const priorStart = shiftDay(start, -days);
  const changes: SpendChange[] = [];
  for (const [uid, , bd, agent, , , , purchases] of rows) {
    let priorCount = 0;
    let currentCount = 0;
    let prior = 0;
    let current = 0;
    for (const [date, count, amount] of purchases) {
      if (date < priorStart || date > end) continue;
      if (date < start) {
        prior += amount;
        priorCount += count;
      } else {
        current += amount;
        currentCount += count;
      }
    }
    if (!priorCount && !currentCount) continue;
    const group = priorCount && currentCount ? "both" : priorCount ? "prior" : "current";
    const delta = current - prior;
    changes.push({uid, bd, agent, group, prior, current, delta: Math.abs(delta) < 1e-9 ? 0 : delta});
  }
  return changes.sort((a, b) => a.delta - b.delta || a.uid.localeCompare(b.uid));
}
