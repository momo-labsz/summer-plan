import { describe, it, expect } from 'vitest';
import ingredients from '../../src/data/ingredients.json';
import { macrosFor, macrosPerPortion } from '../../src/domain/nutrition';
import type { Ingredient, Recipe } from '../../src/domain/types';

const map = new Map((ingredients as Ingredient[]).map((i) => [i.id, i]));
const oats = map.get('havregryn')!;

describe('macrosFor', () => {
  it('gives the 80 g share of havregryn per100g values', () => {
    const m = macrosFor([{ ingredientId: 'havregryn', grams: 80 }], map);
    expect(m.kcal).toBeCloseTo(oats.per100g.kcal * 0.8, 1);
    expect(m.protein).toBeCloseTo(oats.per100g.protein * 0.8, 1);
    expect(m.fat).toBeCloseTo(oats.per100g.fat * 0.8, 1);
    expect(m.carbs).toBeCloseTo(oats.per100g.carbs * 0.8, 1);
  });

  it('adds several ingredients', () => {
    const milk = map.get('mellanmjolk')!;
    const m = macrosFor([{ ingredientId: 'havregryn', grams: 100 }, { ingredientId: 'mellanmjolk', grams: 200 }], map);
    expect(m.kcal).toBeCloseTo(oats.per100g.kcal + milk.per100g.kcal * 2, 5);
  });

  it('throws on an unknown ingredient instead of counting it as zero', () => {
    expect(() => macrosFor([{ ingredientId: 'nope', grams: 10 }], map)).toThrow(/nope/);
  });
});

describe('macrosPerPortion', () => {
  it('divides the recipe total by its portions', () => {
    const r: Recipe = { id: 'r', nameEn: 'R', slot: 'breakfast', portions: 2, ingredients: [{ ingredientId: 'havregryn', grams: 160 }], stepsEn: [], reheats: false };
    expect(macrosPerPortion(r, map).kcal).toBeCloseTo(oats.per100g.kcal * 0.8, 5);
  });
});
