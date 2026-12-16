import { addDays, daysBetween } from './dates';

export type WeightEntry = { date: string; kg: number };

export type Advice =
  | { kind: 'not-enough-data' }
  | { kind: 'keep'; lossPerWeek: number }
  | { kind: 'eat-less'; lossPerWeek: number; deltaKcal: -175 }
  | { kind: 'eat-more'; lossPerWeek: number; deltaKcal: 175 };

/** A 7-day average needs at least this many weigh-ins in the week. */
export const MIN_ENTRIES_PER_WEEK = 4;
export const CHECK_EVERY_DAYS = 14;
export const LOW_LOSS = 0.3;
export const HIGH_LOSS = 1.2;

/** Average of the weigh-ins from weekStart to weekStart + 6, or null with fewer than 4 of them. */
export function weekAverage(entries: WeightEntry[], weekStart: string): number | null {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = entries.filter((e) => e.date >= weekStart && e.date <= weekEnd);
  if (inWeek.length < MIN_ENTRIES_PER_WEEK) return null;
  return inWeek.reduce((sum, e) => sum + e.kg, 0) / inWeek.length;
}

/** Every 14th day after the start, up to and including `until`. */
export function checkDates(startDate: string, until: string): string[] {
  const dates: string[] = [];
  for (let d = addDays(startDate, CHECK_EVERY_DAYS); d <= until; d = addDays(d, CHECK_EVERY_DAYS)) dates.push(d);
  return dates;
}

/**
 * Weekly loss at a check: the average of the week before the last week minus the average of the
 * last week (the 7 days just before the check date). Rounded to 0.1 kg, the way the screen shows it,
 * so the advice never contradicts the number next to it (0.26 shows as 0.3, so it counts as 0.3).
 */
function lossAt(checkDate: string, entries: WeightEntry[]): number | null {
  const current = weekAverage(entries, addDays(checkDate, -7));
  const previous = weekAverage(entries, addDays(checkDate, -14));
  if (current === null || previous === null) return null;
  // The tiny epsilon keeps a value like 0.25 (stored as 0.2499999...) from rounding the wrong way.
  return Math.round((previous - current) * 10 + 1e-9) / 10;
}

/**
 * The advice at a check date (part 5 of the 6-month plan):
 * - loss under 0.3 kg a week at this check and at the check before: eat 150-200 kcal less (-175);
 * - loss over 1.2 kg a week: eat 150-200 kcal more (+175);
 * - otherwise keep everything the same.
 * It only advises; the target changes when the user taps "apply".
 */
export function adviceAt(checkDate: string, entries: WeightEntry[], startDate: string): Advice {
  const loss = lossAt(checkDate, entries);
  if (loss === null) return { kind: 'not-enough-data' };
  if (loss > HIGH_LOSS) return { kind: 'eat-more', lossPerWeek: loss, deltaKcal: 175 };
  if (loss < LOW_LOSS) {
    const previousCheck = addDays(checkDate, -CHECK_EVERY_DAYS);
    if (daysBetween(startDate, previousCheck) >= CHECK_EVERY_DAYS) {
      const before = lossAt(previousCheck, entries);
      if (before !== null && before < LOW_LOSS) return { kind: 'eat-less', lossPerWeek: loss, deltaKcal: -175 };
    }
  }
  return { kind: 'keep', lossPerWeek: loss };
}

/**
 * Reads a weight typed on a phone: "99,4" (Swedish keyboard), "99.4" or " 99 ".
 * Returns null for anything else, and for weights outside 30-300 kg.
 */
export function parseKg(input: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const kg = Number(`${m[1]}.${m[2] ?? '0'}`);
  if (!Number.isFinite(kg) || kg < 30 || kg > 300) return null;
  return kg;
}
