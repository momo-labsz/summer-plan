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

/** The first line of This week before the food has started: what to eat until then. */
export function leadText(foodStart: FoodStart, today: string): string {
  if (foodStart === LATER) {
    return startWeekends(today).length > 0
      ? `${answerText(foodStart, today)} Until you start, eat normal meals.`
      : `There is no start weekend left: the plan ends on ${formatDayLong(PLAN_END)}. Eat normal meals and follow the gym days.`;
  }
  // The Sunday of the start weekend already has its dinner from the first pot.
  const until = { 'trip-1': "Eat normal meals until Sunday's dinner.", 'trip-2': 'Eat normal meals until dinner tonight.', 'not-yet': 'Until then, eat normal meals.', food: '' }[foodPhase(today, foodStart)];
  return `${answerText(foodStart, today)} ${until}`;
}
