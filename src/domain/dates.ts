/**
 * Calendar dates as 'YYYY-MM-DD' strings. These are dates, not moments: the maths runs on the
 * calendar fields only (via Date.UTC, which has no daylight saving), so a week across the switch to
 * summer time (2027-03-28 in Sweden) still has 7 days. Turning "now" into the user's local date lives in
 * src/ui/week.ts.
 */
const DAY_MS = 86_400_000;

function toDayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Not a date: ${date}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** A real calendar day as YYYY-MM-DD ("2027-02-31" is not one). */
export function isDate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && fromDayNumber(toDayNumber(v)) === v;
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return toDayNumber(b) - toDayNumber(a);
}

/** 0 = Monday ... 6 = Sunday. */
export function weekdayIndex(date: string): number {
  return (((toDayNumber(date) + 3) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}
