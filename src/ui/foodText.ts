import { addDays } from '../domain/dates';
import { LATER, startWeekends, type FoodStart, type ThingsToGet } from '../domain/foodStart';
import { PLAN_END } from '../domain/plan';
import { formatDayLong, formatWeekend } from './format';

const weekendBefore = (monday: string) => formatWeekend(addDays(monday, -2));

/** The person's answer, as one sentence. */
export function answerText(foodStart: FoodStart | null, today: string): string {
  if (foodStart === null) return "The app does not know yet if you cook the plan's food.";
  if (foodStart === LATER) return startWeekends(today).length > 0 ? 'You have not chosen a start weekend yet.' : 'You have not started with the food.';
  return `Your food ${foodStart <= today ? 'started' : 'starts'} on ${formatDayLong(foodStart)}.`;
}

/**
 * The line right after an answer: it says back what was tapped, then what the app makes of it.
 * `beforeWeekend`: the answer was "Before that", so an unknown weekend before this one (its Saturday).
 */
export function savedText(foodStart: FoodStart, today: string, beforeWeekend?: string): string {
  if (foodStart === LATER) return startWeekends(today).length > 0 ? 'Saved. Choose your weekend when you know it.' : `Saved. ${answerText(foodStart, today)}`;
  if (beforeWeekend) return `Saved: before ${formatWeekend(beforeWeekend)}. The app counts from ${formatDayLong(foodStart)}.`;
  return `Saved: ${weekendBefore(foodStart)}. ${answerText(foodStart, today)}`;
}

/** Before the food has started: when it will, and what to eat until then. The same on each of those days. */
export function leadText(foodStart: FoodStart, today: string): string {
  if (foodStart === LATER) {
    return startWeekends(today).length > 0
      ? `${answerText(foodStart, today)} Until you start, eat normal meals.`
      : `There is no start weekend left: the plan ends on ${formatDayLong(PLAN_END)}. Eat normal meals and follow the gym days.`;
  }
  // With the date: weeks before the start, "Sunday's dinner" would be read as the next Sunday.
  return `${answerText(foodStart, today)} Eat normal meals until dinner on ${formatDayLong(addDays(foodStart, -1))}.`;
}

/** "You shop and cook on 2 and 3 January." */
export function shopAndCookText(monday: string): string {
  return `You shop and cook on ${weekendBefore(monday)}.`;
}

/** "Before Sunday 3 January, get ...", or "Before the first Sunday, get ..." while there is no weekend. */
export function getText({ day, date, things }: ThingsToGet): string {
  return `Before ${date ? formatDayLong(date) : `the first ${day}`}, get ${things}.`;
}
