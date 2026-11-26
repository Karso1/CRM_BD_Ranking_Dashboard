import type { ClientRecord } from './api-clients';

const DAY = 86400000;

/** Dates are calendar dates as displayed in the export, not 24-hour periods. */
function calendarDay(value: string): number | null {
  const text = value.trim();
  const serial = Number(text);
  if (serial > 20000 && serial < 100000) return Math.floor(serial) - 25569;
  const match = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:$|[ T]\d{2}:\d{2})/.exec(text);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.getTime() / DAY;
}

export type ApplicationAge = { kind: 'waiting' | 'completed' | 'closed-missing' | 'unavailable'; days: number | null };

/** Never keep accumulating time for an ended or unknown-status application. */
export function applicationAge(record: ClientRecord, today: string): ApplicationAge {
  const start = calendarDay(record['Submitted at'] ?? '');
  const current = calendarDay(today);
  const waiting = record.Status === 'Under Review';
  const end = waiting ? current : calendarDay(record['Completed at'] ?? '');
  const knownClosed = ['Approved', 'Rejected', 'Recalled', 'Canceled', 'Cancelled', 'Withdrawn', 'Terminated', 'Deleted'].includes(record.Status);
  if (!waiting && end === null) return { kind: knownClosed ? 'closed-missing' : 'unavailable', days: null };
  if (start === null || current === null || end === null || end < start || end > current) return { kind: 'unavailable', days: null };
  return { kind: waiting ? 'waiting' : 'completed', days: end - start };
}

/** Sort the displayed numeric duration; unavailable durations stay last. */
export function compareApplicationAge(a: ClientRecord, b: ClientRecord, today: string, order: 'asc' | 'desc'): number {
  const left = applicationAge(a, today).days, right = applicationAge(b, today).days;
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return order === 'asc' ? left - right : right - left;
}

/** Include every imported status, including statuses added by future exports. */
export function applicationStatusCounts(records: ClientRecord[]): { status: string; count: number }[] {
  const counts = new Map<string, number>([['Under Review', 0], ['Approved', 0], ['Rejected', 0]]);
  for (const record of records) counts.set(record.Status, (counts.get(record.Status) ?? 0) + 1);
  const standard = ['Under Review', 'Approved', 'Rejected'];
  const extra = [...counts.keys()].filter(status => !standard.includes(status)).sort();
  return [...standard, ...extra].map(status => ({ status, count: counts.get(status)! }));
}
