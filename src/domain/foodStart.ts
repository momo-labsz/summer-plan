import { addDays, isDate, weekdayIndex } from './dates';
import { PLAN, PLAN_START, PLAN_WEEKS, weekStartOf } from './plan';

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

export type StartWeekend = {
  saturday: string;
  sunday: string;
  /** The first Monday with the plan's food. */
  monday: string;
  /** Today is in this weekend. */
  now: boolean;
};

/** The weekend before a Monday. */
const weekendBefore = (monday: string, today: string): StartWeekend => {
  const [saturday, sunday] = [addDays(monday, -2), addDays(monday, -1)];
  return { saturday, sunday, monday, now: today === saturday || today === sunday };
};

/**
 * The next weekends to start on. The current one counts until Sunday evening: both trips fit in one
 * day. There is none after 12 and 13 June.
 */
export function startWeekends(today: string): StartWeekend[] {
  const first = addDays(mondayOf(today), 7);
  return Array.from({ length: MOST }, (_, i) => weekendBefore(addDays(first, 7 * i), today)).filter((w) => w.monday <= LAST_START);
}

/**
 * The weekends the first shop can have been on, newest first; the current one from its Saturday on.
 * `earlier`: there are more than fit.
 */
export function startedWeekends(today: string): { weekends: StartWeekend[]; earlier: boolean } {
  const next = mondayOf(addDays(today, 2));
  const all: StartWeekend[] = [];
  for (let m = next > LAST_START ? LAST_START : next; m >= PLAN_START; m = addDays(m, -7)) all.push(weekendBefore(m, today));
  return { weekends: all.slice(0, MOST), earlier: all.length > MOST };
}

/** The first Sunday, Monday and Wednesday with the plan's food, counted from its first Monday. */
const FIRST_DAYS = { sun: { day: 'Sunday', offset: -1 }, mon: { day: 'Monday', offset: 0 }, wed: { day: 'Wednesday', offset: 2 } } as const;

/** `date` is null as long as no weekend is chosen. */
export type ThingsToGet = { day: string; date: string | null; things: string };

/** What to have at home before the first days with the plan's food; a line goes when its day is over. */
export function thingsToGet(foodStart: FoodStart, today: string): ThingsToGet[] {
  const monday = startMonday(foodStart);
  return PLAN.foodStart.getBefore
    .map(({ day, things }) => ({ day: FIRST_DAYS[day].day, date: monday && addDays(monday, FIRST_DAYS[day].offset), things }))
    .filter((t) => t.date === null || t.date >= today);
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
