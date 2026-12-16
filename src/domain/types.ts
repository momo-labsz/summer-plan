export type StoreSection = 'frukt-gront' | 'kott-chark' | 'mejeri' | 'skafferi' | 'frys' | 'brod' | 'ovrigt';

/** Store sections in the order the user walks them; the shopping list follows this order. */
export const STORE_SECTIONS: readonly StoreSection[] = ['frukt-gront', 'kott-chark', 'mejeri', 'skafferi', 'frys', 'brod', 'ovrigt'];

export type Macros = { kcal: number; protein: number; fat: number; carbs: number };

export type Ingredient = {
  id: string;
  /** Name as on the shelf, in Swedish. */
  nameSv: string;
  section: StoreSection;
  per100g: Macros;
  /** Where the nutrition values come from (Livsmedelsverket food number and name). */
  source: string;
  /** Optional: grams of one piece, for things sold by count (eggs). Display only. */
  pieceGrams?: number;
};

export type RecipeIngredient = { ingredientId: string; grams: number };

export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'evening';

export type Recipe = {
  id: string;
  nameEn: string;
  slot: MealSlot;
  portions: number;
  ingredients: RecipeIngredient[];
  stepsEn: string[];
  reheats: boolean;
  /** Optional: spices and other things with no real calories, in Swedish (salt, svartpeppar). */
  pantrySv?: string[];
};
