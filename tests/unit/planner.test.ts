import { describe, it, expect } from 'vitest';
import { planWeek, swapMeal, dayMacros, dayFits, type WeekPlan } from '../../src/domain/planner';
import type { Recipe } from '../../src/domain/types';
import { recipes, ingredientMap } from './helpers';

const targets = { kcal: 2600, protein: 170 };

describe('planWeek', () => {
  const plan = planWeek('2026-12-21', recipes, ingredientMap, targets, 1);

  it('returns 7 days from Monday 2026-12-21 to Sunday 2026-12-27', () => {
    expect(plan.weekStart).toBe('2026-12-21');
    expect(plan.days.map((d) => d.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
  });

  it('every day has all five meals', () => {
    for (const d of plan.days) expect(d.meals.map((m) => m.slot).sort()).toEqual(['breakfast', 'dinner', 'evening', 'lunch', 'snack']);
  });

  it('every day is within 150 kcal of 2600', () => {
    for (const d of plan.days) {
      const m = dayMacros(d, recipes, ingredientMap);
      expect(Math.abs(m.kcal - 2600), `${d.date}: ${m.kcal}`).toBeLessThanOrEqual(150);
    }
  });

  it('every day has at least 160 g protein', () => {
    for (const d of plan.days) expect(dayMacros(d, recipes, ingredientMap).protein, d.date).toBeGreaterThanOrEqual(160);
  });

  it('has 2 or 3 cook days, all inside the week', () => {
    expect(plan.cookDays.length).toBeGreaterThanOrEqual(2);
    expect(plan.cookDays.length).toBeLessThanOrEqual(3);
    for (const c of plan.cookDays) expect(plan.days.map((d) => d.date)).toContain(c);
  });

  it('lunch and dinner on non-cook days are leftovers of an earlier cook day in the same week', () => {
    for (const d of plan.days) {
      for (const slot of ['lunch', 'dinner'] as const) {
        const meal = d.meals.find((m) => m.slot === slot)!;
        if (plan.cookDays.includes(d.date)) {
          expect(meal.isLeftover, `${d.date} ${slot}`).toBe(false);
        } else {
          expect(meal.isLeftover, `${d.date} ${slot}`).toBe(true);
          const cooked = plan.days.filter((x) => x.date < d.date && plan.cookDays.includes(x.date)).map((x) => x.meals.find((m) => m.slot === slot)!.recipeId);
          expect(cooked, `${d.date} ${slot}`).toContain(meal.recipeId);
        }
      }
    }
  });

  it('no leftover is older than 2 days (food safety)', () => {
    const dayIndex = (date: string) => plan.days.findIndex((d) => d.date === date);
    for (const d of plan.days) {
      if (plan.cookDays.includes(d.date)) continue;
      const lastCook = plan.cookDays.filter((c) => c < d.date).sort().pop()!;
      expect(dayIndex(d.date) - dayIndex(lastCook)).toBeLessThanOrEqual(2);
    }
  });

  it('only uses breakfast, snack and evening portions from 0.5 to 2 in steps of 0.25', () => {
    for (const d of plan.days) {
      for (const m of d.meals.filter((m) => !['lunch', 'dinner'].includes(m.slot))) {
        expect(m.portions).toBeGreaterThanOrEqual(0.5);
        expect(m.portions).toBeLessThanOrEqual(2);
        expect((m.portions * 4) % 1).toBe(0);
      }
    }
  });

  it('gives the same plan for the same seed', () => {
    expect(planWeek('2026-12-21', recipes, ingredientMap, targets, 1)).toEqual(plan);
  });

  it('gives a different plan for another seed', () => {
    expect(planWeek('2026-12-21', recipes, ingredientMap, targets, 2)).not.toEqual(plan);
  });

  it('keeps calendar dates through the daylight-saving week (2027-03-22 to 2027-03-28)', () => {
    const dst = planWeek('2027-03-22', recipes, ingredientMap, targets, 1);
    expect(dst.days.map((d) => d.date)).toEqual(['2027-03-22', '2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28']);
  });

  it('also hits other targets (2400 kcal)', () => {
    const p = planWeek('2026-12-21', recipes, ingredientMap, { kcal: 2400, protein: 170 }, 3);
    for (const d of p.days) expect(dayFits(dayMacros(d, recipes, ingredientMap), { kcal: 2400, protein: 170 }), d.date).toBe(true);
  });
});

describe('swapMeal', () => {
  const plan = planWeek('2026-12-21', recipes, ingredientMap, targets, 1);
  const recipeIn = (p: WeekPlan, date: string, slot: string) => p.days.find((d) => d.date === date)!.meals.find((m) => m.slot === slot)!.recipeId;

  it('swaps breakfast to a different recipe and the day stays within targets', () => {
    const res = swapMeal(plan, '2026-12-22', 'breakfast', recipes, ingredientMap, targets);
    if ('error' in res) throw new Error(res.error);
    expect(recipeIn(res.plan, '2026-12-22', 'breakfast')).not.toBe(recipeIn(plan, '2026-12-22', 'breakfast'));
    expect(dayFits(dayMacros(res.plan.days[1]!, recipes, ingredientMap), targets)).toBe(true);
  });

  it('swapping a leftover dinner swaps the whole batch, and every day stays within targets', () => {
    const before = recipeIn(plan, '2026-12-22', 'dinner');
    const res = swapMeal(plan, '2026-12-22', 'dinner', recipes, ingredientMap, targets);
    if ('error' in res) throw new Error(res.error);
    const after = recipeIn(res.plan, '2026-12-22', 'dinner');
    expect(after).not.toBe(before);
    expect(recipeIn(res.plan, '2026-12-21', 'dinner')).toBe(after); // the cook day of that batch
    for (const d of res.plan.days) expect(dayFits(dayMacros(d, recipes, ingredientMap), targets), d.date).toBe(true);
  });

  it('does not change the plan it was given', () => {
    const copy = structuredClone(plan);
    swapMeal(plan, '2026-12-22', 'breakfast', recipes, ingredientMap, targets);
    expect(plan).toEqual(copy);
  });

  it('returns no-alternative when only one recipe exists for that slot (Review Focus 3)', () => {
    const oneBreakfast: Recipe[] = [...recipes.filter((r) => r.slot !== 'breakfast'), recipes.find((r) => r.slot === 'breakfast')!];
    const p = planWeek('2026-12-21', oneBreakfast, ingredientMap, targets, 1);
    expect(swapMeal(p, '2026-12-22', 'breakfast', oneBreakfast, ingredientMap, targets)).toEqual({ error: 'no-alternative' });
  });

  it('swapping again and again cycles through other recipes', () => {
    let p = plan;
    const seen = new Set([recipeIn(p, '2026-12-23', 'snack')]);
    for (let i = 0; i < 3; i++) {
      const res = swapMeal(p, '2026-12-23', 'snack', recipes, ingredientMap, targets);
      if ('error' in res) break;
      p = res.plan;
      seen.add(recipeIn(p, '2026-12-23', 'snack'));
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});

import { isUsablePlan } from '../../src/domain/planner';

describe('isUsablePlan (a stored or restored plan must still match the recipe library)', () => {
  const plan = planWeek('2026-12-21', recipes, ingredientMap, targets, 1);

  it('accepts a plan made by planWeek', () => {
    expect(isUsablePlan(plan, '2026-12-21', recipes)).toBe(true);
  });

  it('refuses a plan with a recipe that is no longer in the library', () => {
    const p = structuredClone(plan);
    p.days[2]!.meals[0]!.recipeId = 'renamed-recipe';
    expect(isUsablePlan(p, '2026-12-21', recipes)).toBe(false);
  });

  it('refuses a recipe in the wrong slot, a missing meal, a wrong week or odd portions', () => {
    const wrongSlot = structuredClone(plan);
    wrongSlot.days[0]!.meals.find((m) => m.slot === 'breakfast')!.recipeId = recipes.find((r) => r.slot === 'dinner')!.id;
    const missing = structuredClone(plan);
    missing.days[0]!.meals.pop();
    const badPortions = structuredClone(plan);
    badPortions.days[0]!.meals[0]!.portions = -1;
    const sixDays = structuredClone(plan);
    sixDays.days.pop();
    expect(isUsablePlan(wrongSlot, '2026-12-21', recipes)).toBe(false);
    expect(isUsablePlan(missing, '2026-12-21', recipes)).toBe(false);
    expect(isUsablePlan(badPortions, '2026-12-21', recipes)).toBe(false);
    expect(isUsablePlan(sixDays, '2026-12-21', recipes)).toBe(false);
    expect(isUsablePlan(plan, '2026-12-28', recipes)).toBe(false);
    expect(isUsablePlan({ nonsense: true } as unknown as WeekPlan, '2026-12-21', recipes)).toBe(false);
  });
});

import { refitFrom, replanFrom } from '../../src/domain/planner';

describe('refitFrom: fit the week to new targets from today on (review 2, I2)', () => {
  const plan = planWeek('2026-12-21', recipes, ingredientMap, targets, 1);
  const lower = { kcal: 2400, protein: 170 };
  const res = refitFrom(plan, '2026-12-23', recipes, ingredientMap, lower);
  const batchMeals = (p: WeekPlan) => p.days.map((d) => d.meals.filter((m) => m.slot === 'lunch' || m.slot === 'dinner'));

  it('leaves the days before today exactly as they were', () => {
    expect(res.plan.days.slice(0, 2)).toEqual(plan.days.slice(0, 2));
  });

  it('keeps every lunch and dinner batch of the week', () => {
    expect(batchMeals(res.plan)).toEqual(batchMeals(plan));
    expect(res.plan.cookDays).toEqual(plan.cookDays);
  });

  it('makes today and every later day fit the new targets', () => {
    for (const d of res.plan.days.slice(2)) expect(dayFits(dayMacros(d, recipes, ingredientMap), lower), d.date).toBe(true);
    expect(res.unfit).toEqual([]);
  });

  it('names the days it cannot fit, and still gives the closest plan', () => {
    const tooLow = refitFrom(plan, '2026-12-23', recipes, ingredientMap, { kcal: 1500, protein: 170 });
    expect(tooLow.unfit.length).toBeGreaterThan(0);
    for (const date of tooLow.unfit) expect(date >= '2026-12-23').toBe(true);
    expect(tooLow.plan.days).toHaveLength(7);
  });
});

describe('replanFrom: a new plan for the rest of the week (review 2, I2)', () => {
  const plan = planWeek('2026-12-21', recipes, ingredientMap, targets, 1);
  const recipeOf = (p: WeekPlan, date: string, slot: string) => p.days.find((d) => d.date === date)!.meals.find((m) => m.slot === slot)!.recipeId;

  it('on Wednesday: Monday and Tuesday stay exactly as they were, and the batch cooked today is kept', () => {
    const res = replanFrom(plan, '2026-12-23', recipes, ingredientMap, targets, 99);
    expect(res.plan.days.slice(0, 2)).toEqual(plan.days.slice(0, 2));
    for (const date of ['2026-12-23', '2026-12-24']) {
      for (const slot of ['lunch', 'dinner']) expect(recipeOf(res.plan, date, slot), `${date} ${slot}`).toBe(recipeOf(plan, date, slot));
    }
  });

  it('on Wednesday: changes the batches cooked later (Friday), and every day from today fits', () => {
    const differs = [2, 3, 4, 5, 6, 7, 8].some((seed) => {
      const res = replanFrom(plan, '2026-12-23', recipes, ingredientMap, targets, seed);
      return recipeOf(res.plan, '2026-12-25', 'lunch') !== recipeOf(plan, '2026-12-25', 'lunch') || recipeOf(res.plan, '2026-12-25', 'dinner') !== recipeOf(plan, '2026-12-25', 'dinner');
    });
    expect(differs).toBe(true);
    const res = replanFrom(plan, '2026-12-23', recipes, ingredientMap, targets, 5);
    for (const d of res.plan.days.slice(2)) expect(dayFits(dayMacros(d, recipes, ingredientMap), targets), d.date).toBe(true);
    expect(res.unfit).toEqual([]);
  });

  it('the result is still a usable plan with leftovers that follow their cook day', () => {
    const res = replanFrom(plan, '2026-12-23', recipes, ingredientMap, targets, 5);
    expect(isUsablePlan(res.plan, '2026-12-21', recipes)).toBe(true);
    for (const slot of ['lunch', 'dinner']) {
      expect(recipeOf(res.plan, '2026-12-26', slot)).toBe(recipeOf(res.plan, '2026-12-25', slot));
      expect(recipeOf(res.plan, '2026-12-27', slot)).toBe(recipeOf(res.plan, '2026-12-25', slot));
    }
  });

  it('for a week that has not started (next week), everything may change', () => {
    const next = planWeek('2026-12-28', recipes, ingredientMap, targets, 1);
    const res = replanFrom(next, '2026-12-25', recipes, ingredientMap, targets, 7);
    expect(res.plan).not.toEqual(next);
    expect(res.plan.weekStart).toBe('2026-12-28');
  });
});

import { targetsReachable } from '../../src/domain/planner';

describe('targetsReachable (review 2, M6)', () => {
  it('is true for targets the recipes can fit every day', () => {
    expect(targetsReachable({ kcal: 2600, protein: 170 }, '2026-12-21', recipes, ingredientMap)).toBe(true);
    expect(targetsReachable({ kcal: 2000, protein: 170 }, '2026-12-21', recipes, ingredientMap)).toBe(true);
  });

  it('is false when the recipes cannot reach them', () => {
    expect(targetsReachable({ kcal: 1800, protein: 170 }, '2026-12-21', recipes, ingredientMap)).toBe(false);
    expect(targetsReachable({ kcal: 2000, protein: 220 }, '2026-12-21', recipes, ingredientMap)).toBe(false);
  });
});
