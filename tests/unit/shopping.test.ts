import { describe, it, expect } from 'vitest';
import { buildShoppingList, buildPantryList, formatAmount } from '../../src/domain/shopping';
import { planWeek, type WeekPlan } from '../../src/domain/planner';
import { STORE_SECTIONS, type Ingredient, type Recipe } from '../../src/domain/types';
import { recipes, ingredientMap } from './helpers';

const ing = (id: string, section: Ingredient['section'], nameSv = id): Ingredient => ({ id, nameSv, section, per100g: { kcal: 100, protein: 10, fat: 1, carbs: 1 }, source: 'test' });
const testIngredients = new Map<string, Ingredient>([
  ['kyckling', ing('kyckling', 'kott-chark', 'Kycklingfilé')],
  ['ris', ing('ris', 'skafferi', 'Ris')],
  ['lok', ing('lok', 'frukt-gront', 'Gul lök')],
  ['agg', ing('agg', 'mejeri', 'Ägg')],
  ['bröd', ing('bröd', 'brod', 'Bröd')],
]);
const recipe = (id: string, slot: Recipe['slot'], portions: number, items: [string, number][]): Recipe => ({
  id, nameEn: id, slot, portions, reheats: true, stepsEn: ['x'], ingredients: items.map(([ingredientId, grams]) => ({ ingredientId, grams })),
});
const wok = recipe('wok', 'lunch', 2, [['kyckling', 300], ['ris', 200], ['lok', 100]]);
const curry = recipe('curry', 'dinner', 2, [['kyckling', 450]]);
const eggs = recipe('eggs', 'breakfast', 1, [['agg', 100], ['bröd', 80]]);
const testRecipes = [wok, curry, eggs];

const plan: WeekPlan = {
  weekStart: '2026-12-21',
  cookDays: ['2026-12-21'],
  days: [
    { date: '2026-12-21', meals: [
      { slot: 'breakfast', recipeId: 'eggs', portions: 1, isLeftover: false },
      { slot: 'lunch', recipeId: 'wok', portions: 1, isLeftover: false },
      { slot: 'dinner', recipeId: 'curry', portions: 1, isLeftover: false },
    ] },
    { date: '2026-12-22', meals: [
      { slot: 'breakfast', recipeId: 'eggs', portions: 1.5, isLeftover: false },
      { slot: 'lunch', recipeId: 'wok', portions: 1, isLeftover: true },
      { slot: 'dinner', recipeId: 'curry', portions: 1, isLeftover: true },
    ] },
  ],
};

describe('buildShoppingList', () => {
  const list = buildShoppingList(plan, testRecipes, testIngredients);
  const grams = (id: string) => list.find((l) => l.ingredientId === id)?.grams;

  it('adds kycklingfilé from two recipes (300 g and 450 g) into one line of 750 g', () => {
    expect(list.filter((l) => l.ingredientId === 'kyckling')).toHaveLength(1);
    expect(grams('kyckling')).toBe(750);
  });

  it('cook-day batches add their full amounts and leftovers add nothing more', () => {
    expect(grams('ris')).toBe(200);
    expect(grams('lok')).toBe(100);
  });

  it('a leftover with no cook meal before it adds nothing', () => {
    const onlyLeftover: WeekPlan = { ...plan, days: [{ date: '2026-12-22', meals: [{ slot: 'lunch', recipeId: 'wok', portions: 1, isLeftover: true }] }] };
    expect(buildShoppingList(onlyLeftover, testRecipes, testIngredients)).toEqual([]);
  });

  it('a batch eaten fewer times than the recipe portions adds that share only', () => {
    const half: WeekPlan = { ...plan, days: [{ date: '2026-12-21', meals: [{ slot: 'lunch', recipeId: 'wok', portions: 1, isLeftover: false }] }] };
    expect(buildShoppingList(half, testRecipes, testIngredients).find((l) => l.ingredientId === 'ris')!.grams).toBe(100);
  });

  it('breakfast adds what is eaten each day (1 + 1.5 portions)', () => {
    expect(grams('agg')).toBe(250);
    expect(grams('bröd')).toBe(200);
  });

  it('comes in store-section order, then by name', () => {
    expect(list.map((l) => l.section)).toEqual(['frukt-gront', 'kott-chark', 'mejeri', 'skafferi', 'brod']);
    const real = buildShoppingList(planWeek('2026-12-21', recipes, ingredientMap, { kcal: 2600, protein: 170 }, 1), recipes, ingredientMap);
    const keys = real.map((l) => [STORE_SECTIONS.indexOf(l.section), l.nameSv] as const);
    const sorted = [...keys].sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1], 'sv'));
    expect(keys).toEqual(sorted);
  });

  it('rounds grams to whole grams', () => {
    for (const l of buildShoppingList(planWeek('2026-12-21', recipes, ingredientMap, { kcal: 2600, protein: 170 }, 1), recipes, ingredientMap)) {
      expect(Number.isInteger(l.grams)).toBe(true);
    }
  });
});

describe('buildPantryList', () => {
  it('lists each spice of the week once, sorted', () => {
    const r: Recipe[] = [{ ...wok, pantrySv: ['salt', 'svartpeppar'] }, { ...curry, pantrySv: ['currypulver', 'salt'] }, eggs];
    expect(buildPantryList(plan, r)).toEqual(['currypulver', 'salt', 'svartpeppar']);
  });
});

describe('formatAmount', () => {
  it.each([
    [600, '600 g'],
    [999, '999 g'],
    [1000, '1 kg'],
    [1200, '1,2 kg'],
    [1250, '1,3 kg'],
    [2040, '2 kg'],
  ])('%s g is "%s"', (g, text) => {
    expect(formatAmount(g)).toBe(text);
  });
});

import { lineStatus } from '../../src/domain/shopping';

describe('lineStatus: a tick covers the amount that was ticked (review 2, I3)', () => {
  const line = { ingredientId: 'kyckling', nameSv: 'Kycklingfilé', grams: 900, section: 'kott-chark' as const };

  it('an unticked line is open', () => {
    expect(lineStatus(line, false, undefined)).toEqual({ done: false, moreGrams: 0 });
  });

  it('a line ticked for the same or a bigger amount is done', () => {
    expect(lineStatus(line, true, 900)).toEqual({ done: true, moreGrams: 0 });
    expect(lineStatus({ ...line, grams: 600 }, true, 900)).toEqual({ done: true, moreGrams: 0 });
  });

  it('a line ticked for 600 g that now needs 900 g is open again for 300 g more', () => {
    expect(lineStatus(line, true, 600)).toEqual({ done: false, moreGrams: 300 });
  });

  it('a tick saved by an older version (no amount) counts as done', () => {
    expect(lineStatus(line, true, undefined)).toEqual({ done: true, moreGrams: 0 });
  });
});
