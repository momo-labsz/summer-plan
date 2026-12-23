import { foodPhase, LATER, startWeekends, type FoodStart } from '../domain/foodStart';
import { PLAN_END } from '../domain/plan';
import { formatDayLong } from './format';

/** The person's answer, as one sentence. */
export function answerText(foodStart: FoodStart | null, today: string): string {
  if (foodStart === null) return 'You have not answered yet.';
  if (foodStart === LATER) return startWeekends(today).length > 0 ? 'You have not chosen a start weekend yet.' : 'You have not started with the food.';
  return `Your food ${foodStart <= today ? 'started' : 'starts'} on ${formatDayLong(foodStart)}.`;
}

/** The line right after an answer. */
export function savedText(foodStart: FoodStart, today: string): string {
  return foodStart === LATER && startWeekends(today).length > 0 ? 'Saved. Choose your weekend when you know it.' : `Saved. ${answerText(foodStart, today)}`;
}

/** Before the food has started: when it will, and what to eat until then. */
export function leadText(foodStart: FoodStart, today: string): string {
  if (foodStart === LATER) {
    return startWeekends(today).length > 0
      ? `${answerText(foodStart, today)} Until you start, eat normal meals.`
      : `There is no start weekend left: the plan ends on ${formatDayLong(PLAN_END)}. Eat normal meals and follow the gym days.`;
  }
  // On the start weekend the days say it themselves: Sunday's dinner already comes from the first pot.
  return foodPhase(today, foodStart) === 'not-yet' ? `${answerText(foodStart, today)} Until then, eat normal meals.` : answerText(foodStart, today);
}
