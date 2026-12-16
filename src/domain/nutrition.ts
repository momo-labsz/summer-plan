import type { Ingredient, Macros, Recipe, RecipeIngredient } from './types';

export const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };

export function addMacros(a: Macros, b: Macros): Macros {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, fat: a.fat + b.fat, carbs: a.carbs + b.carbs };
}

export function scaleMacros(m: Macros, factor: number): Macros {
  return { kcal: m.kcal * factor, protein: m.protein * factor, fat: m.fat * factor, carbs: m.carbs * factor };
}

/** Macros of a list of ingredient amounts. Throws on an unknown ingredient: never count it as zero. */
export function macrosFor(items: RecipeIngredient[], ingredients: Map<string, Ingredient>): Macros {
  let total = ZERO;
  for (const item of items) {
    const ing = ingredients.get(item.ingredientId);
    if (!ing) throw new Error(`Unknown ingredient: ${item.ingredientId}`);
    total = addMacros(total, scaleMacros(ing.per100g, item.grams / 100));
  }
  return total;
}

/** Macros of one portion of a recipe. */
export function macrosPerPortion(recipe: Recipe, ingredients: Map<string, Ingredient>): Macros {
  return scaleMacros(macrosFor(recipe.ingredients, ingredients), 1 / recipe.portions);
}
