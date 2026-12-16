import { describe, it, expect } from 'vitest';
import { planWeek, swapMeal, refitFrom, replanFrom, dayMacros, dayFits, type WeekPlan } from '../../src/domain/planner';
import { buildShoppingList } from '../../src/domain/shopping';
import { addDays } from '../../src/domain/dates';
import type { MealSlot } from '../../src/domain/types';
import { recipes, ingredientMap } from './helpers';

const byId = new Map(recipes.map((r) => [r.id, r]));

/** What is actually eaten in the week, per ingredient: every meal, leftovers included. */
function eaten(plan: WeekPlan): Map<string, number> {
  const g = new Map<string, number>();
  for (const d of plan.days) {
    for (const m of d.meals) {
      const r = byId.get(m.recipeId)!;
      for (const it of r.ingredients) g.set(it.ingredientId, (g.get(it.ingredientId) ?? 0) + (it.grams * m.portions) / r.portions);
    }
  }
  return g;
}

function expectListEqualsEaten(plan: WeekPlan, label: string) {
  const list = new Map(buildShoppingList(plan, recipes, ingredientMap).map((l) => [l.ingredientId, l.grams]));
  const e = eaten(plan);
  expect([...list.keys()].sort(), label).toEqual([...e.keys()].sort());
  for (const [id, grams] of e) expect(Math.abs(list.get(id)! - grams), `${label} ${id}`).toBeLessThanOrEqual(0.5);
}

describe('sweep: the shopping list equals what is eaten', () => {
  const swaps: [number, MealSlot][] = [[1, 'breakfast'], [3, 'dinner'], [5, 'lunch'], [6, 'snack']];
  for (let w = 0; w < 26; w++) {
    const weekStart = addDays('2026-12-21', 7 * w);
    it(`week of ${weekStart}: plan, swaps, re-fit and re-plan`, () => {
      let plan = planWeek(weekStart, recipes, ingredientMap, { kcal: 2600, protein: 170 }, 500 + w);
      expectListEqualsEaten(plan, 'plan');
      for (const [day, slot] of swaps) {
        const res = swapMeal(plan, addDays(weekStart, day), slot, recipes, ingredientMap, { kcal: 2600, protein: 170 });
        if (!('error' in res)) plan = res.plan;
        expectListEqualsEaten(plan, `swap ${slot}`);
      }
      plan = refitFrom(plan, addDays(weekStart, 2), recipes, ingredientMap, { kcal: 2425, protein: 170 }).plan;
      expectListEqualsEaten(plan, 'refit');
      plan = replanFrom(plan, addDays(weekStart, 3), recipes, ingredientMap, { kcal: 2425, protein: 170 }, 77 + w).plan;
      expectListEqualsEaten(plan, 'replan');
    });
  }
});

describe('sweep: every day fits, for targets 2000 to 3200 kcal at 170 g protein', () => {
  for (let kcal = 2000; kcal <= 3200; kcal += 100) {
    it(`${kcal} kcal, 26 weeks`, () => {
      const t = { kcal, protein: 170 };
      for (let w = 0; w < 26; w++) {
        const plan = planWeek(addDays('2026-12-21', 7 * w), recipes, ingredientMap, t, 900 + w);
        for (const d of plan.days) expect(dayFits(dayMacros(d, recipes, ingredientMap), t), `${kcal} ${d.date}`).toBe(true);
      }
    });
  }
});
