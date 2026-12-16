import type { WeekPlan } from './planner';
import { STORE_SECTIONS, type Ingredient, type MealSlot, type Recipe, type StoreSection } from './types';

export type ShoppingLine = { ingredientId: string; nameSv: string; grams: number; section: StoreSection };

/**
 * The shopping list for a week.
 * Every meal that is not a leftover is cooked or made: it adds its recipe's amounts for the portions
 * it covers, which are its own portions plus those of the leftover meals of the same slot and recipe
 * that follow it (until the next meal of that slot that is not a leftover). A cook-day batch eaten as
 * many times as the recipe has portions therefore adds the recipe's full amounts; leftovers add
 * nothing of their own. Lines are summed per ingredient, rounded to whole grams, and sorted by store
 * section and then by Swedish name.
 */
export function buildShoppingList(plan: WeekPlan, recipes: Recipe[], ingredients: Map<string, Ingredient>): ShoppingLine[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const grams = new Map<string, number>();
  const open = new Map<MealSlot, { recipeId: string; portions: number }>();

  const flush = (slot: MealSlot) => {
    const batch = open.get(slot);
    if (!batch) return;
    const recipe = byId.get(batch.recipeId);
    if (!recipe) throw new Error(`Unknown recipe: ${batch.recipeId}`);
    for (const item of recipe.ingredients) {
      grams.set(item.ingredientId, (grams.get(item.ingredientId) ?? 0) + (item.grams * batch.portions) / recipe.portions);
    }
    open.delete(slot);
  };

  const days = [...plan.days].sort((a, b) => a.date.localeCompare(b.date));
  for (const day of days) {
    for (const meal of day.meals) {
      const batch = open.get(meal.slot);
      if (meal.isLeftover) {
        if (batch && batch.recipeId === meal.recipeId) batch.portions += meal.portions;
        continue;
      }
      flush(meal.slot);
      open.set(meal.slot, { recipeId: meal.recipeId, portions: meal.portions });
    }
  }
  for (const slot of [...open.keys()]) flush(slot);

  const lines: ShoppingLine[] = [];
  for (const [ingredientId, g] of grams) {
    const ing = ingredients.get(ingredientId);
    if (!ing) throw new Error(`Unknown ingredient: ${ingredientId}`);
    lines.push({ ingredientId, nameSv: ing.nameSv, grams: Math.round(g), section: ing.section });
  }
  return lines.sort((a, b) => STORE_SECTIONS.indexOf(a.section) - STORE_SECTIONS.indexOf(b.section) || a.nameSv.localeCompare(b.nameSv, 'sv'));
}

/** Spices and other pantry things the week's recipes use, each once, sorted. */
export function buildPantryList(plan: WeekPlan, recipes: Recipe[]): string[] {
  const used = new Set(plan.days.flatMap((d) => d.meals.map((m) => m.recipeId)));
  const items = new Set(recipes.filter((r) => used.has(r.id)).flatMap((r) => r.pantrySv ?? []));
  return [...items].sort((a, b) => a.localeCompare(b, 'sv'));
}

/** "600 g" under 1 kg, "1,2 kg" from 1 kg up (Swedish decimal comma). */
export function formatAmount(grams: number): string {
  if (grams < 1000) return `${Math.round(grams)} g`;
  const kg = Math.round(grams / 100) / 10;
  return `${String(kg).replace('.', ',')} kg`;
}

/**
 * Whether a shopping line is done. A tick covers the amount the line had when it was ticked; when the
 * week later needs more (a swap or a re-plan), the line opens again for the extra grams. A tick saved
 * without an amount (first version) counts as done.
 */
export function lineStatus(line: ShoppingLine, ticked: boolean, tickedGrams: number | undefined): { done: boolean; moreGrams: number } {
  if (!ticked) return { done: false, moreGrams: 0 };
  if (tickedGrams === undefined || line.grams <= tickedGrams) return { done: true, moreGrams: 0 };
  return { done: false, moreGrams: line.grams - tickedGrams };
}
