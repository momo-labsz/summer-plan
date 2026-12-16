import ingredientsJson from '../data/ingredients.json';
import recipesJson from '../data/recipes.json';
import type { Ingredient, Recipe } from '../domain/types';

/** The recipe library and ingredient table, bundled with the app (they work offline). */
export const INGREDIENTS = ingredientsJson as Ingredient[];
export const INGREDIENT_MAP = new Map(INGREDIENTS.map((i) => [i.id, i]));
export const RECIPES = recipesJson as Recipe[];
export const RECIPE_MAP = new Map(RECIPES.map((r) => [r.id, r]));

/** A stable seed for the first plan of a week, so the first visit is the same on every reload. */
export function seedForWeek(weekStart: string): number {
  let h = 2166136261;
  for (const ch of weekStart) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
