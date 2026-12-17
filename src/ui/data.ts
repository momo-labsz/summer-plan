import ingredientsJson from '../data/ingredients.json';
import type { Ingredient } from '../domain/types';

/** The ingredient table, bundled with the app (it works offline). The meals and steps come from the plan JSON. */
export const INGREDIENTS = ingredientsJson as Ingredient[];
export const INGREDIENT_MAP = new Map(INGREDIENTS.map((i) => [i.id, i]));
