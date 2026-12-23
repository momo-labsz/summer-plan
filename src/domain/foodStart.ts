import { addDays, isDate, weekdayIndex } from './dates';
import { PLAN_START, PLAN_WEEKS, weekStartOf } from './plan';

/**
 * When somebody starts with the plan's food. The weeks follow the calendar, so the food starts on the
 * Monday after the start weekend, and that week's food week (A or B) comes first.
 *
 * What is stored: that Monday (YYYY-MM-DD), or 'later' (not started, and no weekend chosen). Nothing
 * stored means that the question was never answered.
 */
export type FoodStart = string;
export const LATER = 'later';

/** The Monday of week 26, the last food week of the plan. */
export const LAST_START = weekStartOf(PLAN_WEEKS);

export function isFoodStart(v: unknown): v is FoodStart {
  return v === LATER || (isDate(v) && v >= PLAN_START && v <= LAST_START && weekdayIndex(v) === 0);
}

/** The Monday the food starts, or null without one (never answered, or 'later'). */
export function startMonday(foodStart: FoodStart | null): string | null {
  return foodStart === LATER ? null : foodStart;
}

/** The Monday of today's week, kept inside the weeks the food can start in. */
const mondayOf = (today: string) => {
  const monday = addDays(today, -weekdayIndex(today));
  return monday < PLAN_START ? PLAN_START : monday;
};

/** The most answers on one screen. */
const MOST = 6;

/** The Mondays the food can have started on, newest first; `earlier` when there are more than fit. */
export function possibleMondays(today: string): { mondays: string[]; earlier: boolean } {
  const newest = mondayOf(today) > LAST_START ? LAST_START : mondayOf(today);
  const all: string[] = [];
  for (let m = newest; m >= PLAN_START; m = addDays(m, -7)) all.push(m);
  return { mondays: all.slice(0, MOST), earlier: all.length > MOST };
}

export type StartWeekend = {
  saturday: string;
  sunday: string;
  /** The first Monday with the plan's food. */
  monday: string;
  /** Today is in this weekend. */
  now: boolean;
};

/**
 * The next weekends to start on. The current one counts until Sunday evening: both trips fit in one
 * day. There is none after 12 and 13 June.
 */
export function startWeekends(today: string): StartWeekend[] {
  const first = addDays(mondayOf(today), 5);
  return Array.from({ length: MOST }, (_, i) => addDays(first, 7 * i))
    .map((saturday) => ({ saturday, sunday: addDays(saturday, 1), monday: addDays(saturday, 2), now: today >= saturday && today <= addDays(saturday, 1) }))
    .filter((w) => w.monday <= LAST_START);
}

/** What a day is for somebody whose food starts on that Monday. */
export type FoodPhase = 'not-yet' | 'trip-1' | 'trip-2' | 'food';

export function foodPhase(date: string, foodStart: FoodStart | null): FoodPhase {
  const monday = startMonday(foodStart);
  if (monday === null) return 'not-yet';
  if (date >= monday) return 'food';
  if (date === addDays(monday, -1)) return 'trip-2';
  if (date === addDays(monday, -2)) return 'trip-1';
  return 'not-yet';
}
