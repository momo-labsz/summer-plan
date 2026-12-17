import ingredientsJson from '../data/ingredients.json';
import { macrosFor } from './nutrition';
import type { Ingredient, MealSlot } from './types';

/**
 * The plan's "eat less" and "eat more" steps (rotation-weeks.json, swaps). A level says which steps
 * are in use: -1 = eat less step 1, -2 = eat less steps 1 and 2, +1 / +2 the same for eat more.
 * Steps only change breakfast, the snack and the evening meal, never the pots.
 */
export type StepLevel = -2 | -1 | 0 | 1 | 2;

export type SwapPart = {
  /** "weekday-breakfast", "weekend-breakfast", "snack", "evening" or "evening:<recipe id>" */
  meal: string;
  label: string;
  remove: { ingredientId: string; grams: number }[];
  add: { ingredientId: string; grams: number }[];
};
export type SwapStep = {
  step: number;
  name: string;
  parts: SwapPart[];
  perDay: { week: 'A' | 'B'; day: string; kcal: number; protein: number }[];
  weeklyShoppingGrams: Record<'A' | 'B', Record<string, number>>;
};

const INGREDIENTS = new Map((ingredientsJson as Ingredient[]).map((i) => [i.id, i]));

export function stepsForLevel(swaps: { less: SwapStep[]; more: SwapStep[] }, level: StepLevel): SwapStep[] {
  if (level < 0) return swaps.less.slice(0, -level);
  if (level > 0) return swaps.more.slice(0, level);
  return [];
}

/** Whether a step part is about this meal. dayIndex: 0 = Monday ... 6 = Sunday. */
export function partMatches(part: string, meal: { slot: MealSlot; recipeId: string }, dayIndex: number): boolean {
  if (part === 'weekday-breakfast') return meal.slot === 'breakfast' && dayIndex <= 4;
  if (part === 'weekend-breakfast') return meal.slot === 'breakfast' && dayIndex >= 5;
  if (part === 'snack') return meal.slot === 'snack';
  if (part === 'evening') return meal.slot === 'evening';
  if (part.startsWith('evening:')) return meal.slot === 'evening' && meal.recipeId === part.slice('evening:'.length);
  throw new Error(`Unknown step part: ${part}`);
}

/** The meal's grams with the steps applied, and the labels of the parts that changed it. */
export function applySteps(
  meal: { slot: MealSlot; recipeId: string; grams: Record<string, number> },
  dayIndex: number,
  steps: SwapStep[],
): { grams: Record<string, number>; labels: string[] } {
  const grams = { ...meal.grams };
  const labels: string[] = [];
  for (const step of steps) {
    for (const part of step.parts) {
      if (!partMatches(part.meal, meal, dayIndex)) continue;
      for (const r of part.remove) {
        // The plan gives a meal's grams with 1 decimal and a step's with 2 (18.8 g of walnuts, a step
        // removes 18.75 g): less than half a gram left is rounding, not food, so the item goes.
        const left = (grams[r.ingredientId] ?? 0) - r.grams;
        if (left >= 0.5) grams[r.ingredientId] = Math.round(left * 1000) / 1000;
        else delete grams[r.ingredientId];
      }
      for (const a of part.add) grams[a.ingredientId] = Math.round(((grams[a.ingredientId] ?? 0) + a.grams) * 1000) / 1000;
      labels.push(`${step.name}: ${part.label}`);
    }
  }
  return { grams, labels };
}

/** How much a meal's kcal and protein move when its grams change (Livsmedelsverket values). */
export function mealDeltas(meal: { grams: Record<string, number> }, newGrams: Record<string, number>): { kcal: number; protein: number } {
  const items = (g: Record<string, number>) => Object.entries(g).map(([ingredientId, grams]) => ({ ingredientId, grams }));
  const before = macrosFor(items(meal.grams), INGREDIENTS);
  const after = macrosFor(items(newGrams), INGREDIENTS);
  return { kcal: after.kcal - before.kcal, protein: after.protein - before.protein };
}
