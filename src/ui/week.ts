import { addDays, weekdayIndex } from '../domain/dates';

const STOCKHOLM = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Today's calendar date in Sweden, as 'YYYY-MM-DD', whatever time zone the phone is set to. */
export function todayIso(now: Date): string {
  const parts = Object.fromEntries(STOCKHOLM.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** The Monday of the current week in Sweden. */
export function currentWeekStart(now: Date): string {
  const today = todayIso(now);
  return addDays(today, -weekdayIndex(today));
}
