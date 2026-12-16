import ingredientsJson from '../../src/data/ingredients.json';
import recipesJson from '../../src/data/recipes.json';
import type { Ingredient, Recipe } from '../../src/domain/types';

export const ingredients = ingredientsJson as Ingredient[];
export const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));
export const recipes = recipesJson as Recipe[];
