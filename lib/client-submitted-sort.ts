export type SubmittedOrder = 'asc' | 'desc';

function submittedTime(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const serial = Number(text);
  if (serial > 20000 && serial < 100000) return Math.round((serial - 25569) * 86400000);
  // Lark exports ISO-style dates; interpret timezone-less exported wall times
  // consistently rather than depending on the viewer's timezone or DST.
  if (!/^\d{4}[-/]\d{2}[-/]\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(text)) return null;
  const iso = text.replaceAll('/', '-').replace(' ', 'T');
  const explicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const time = Date.parse(explicitZone ? iso : iso.length === 10 ? `${iso}T00:00:00Z` : `${iso}Z`);
  return Number.isFinite(time) ? time : null;
}

/** Keep missing/invalid dates last in both directions; equal dates stay stable. */
export function compareSubmitted(a: string, b: string, order: SubmittedOrder): number {
  const left = submittedTime(a), right = submittedTime(b);
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return order === 'asc' ? left - right : right - left;
}
